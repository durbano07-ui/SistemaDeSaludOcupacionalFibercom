import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  fechaLocal,
  formatearNumeroHistoria,
  type HistoriaDatos,
  type HistoriaDetalle,
} from '@smo/shared';

import { aFechaSql, deFechaSql } from '../../common/fechas.js';
import { type HistoriaClinica, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditoriaService } from '../auditoria/auditoria.service.js';

const MODULO = 'historia_clinica';

function aDetalle(h: HistoriaClinica): HistoriaDetalle {
  return {
    id: h.idHistoria,
    numeroHistoria: h.numeroHistoria,
    fechaApertura: deFechaSql(h.fechaApertura),
    antecedentesPersonales: h.antecedentesPersonales,
    antecedentesQuirurgicos: h.antecedentesQuirurgicos,
    antecedentesFamiliares: h.antecedentesFamiliares,
    alergias: h.alergias,
    consumoTabaco: h.consumoTabaco,
    consumoAlcohol: h.consumoAlcohol,
    otrasSustancias: h.otrasSustancias,
    actividadFisica: h.actividadFisica,
    medicacionHabitual: h.medicacionHabitual,
    actualizadoEn: h.actualizadoEn.toISOString(),
  };
}

@Injectable()
export class HistoriaClinicaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  private async exigirPaciente(idPaciente: number): Promise<void> {
    const paciente = await this.prisma.usuario.findFirst({
      where: {
        idUsuario: idPaciente,
        nombreUsuario: null,
      },
      select: { idUsuario: true },
    });

    if (!paciente) {
      throw new NotFoundException(`Paciente con el id ${idPaciente} no encontrado`);
    }
  }

  async obtener(idPaciente: number): Promise<HistoriaDetalle> {
    await this.exigirPaciente(idPaciente);
    const historia = await this.prisma.historiaClinica.findUnique({
      where: {
        idUsuario: idPaciente,
      },
    });

    if (!historia) {
      throw new NotFoundException(
        `El paciente con ID ${idPaciente} no tiene una historia clínica abierta`,
      );
    }

    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'leer',
      idEntidad: historia.idHistoria,
      idPaciente,
      entidad: 'historia_clinica',
      descripcion: `Ver historia ${historia.numeroHistoria} del paciente ${idPaciente}`,
    });

    return aDetalle(historia);
  }

  async abrir(idPaciente: number, datos: HistoriaDatos): Promise<HistoriaDetalle> {
    await this.exigirPaciente(idPaciente);
    try {
      const nuevaHistoria = await this.prisma.historiaClinica.create({
        data: {
          idUsuario: idPaciente,
          numeroHistoria: formatearNumeroHistoria(idPaciente),
          fechaApertura: aFechaSql(fechaLocal(new Date())),
          antecedentesPersonales: datos.antecedentesPersonales,
          antecedentesQuirurgicos: datos.antecedentesQuirurgicos,
          antecedentesFamiliares: datos.antecedentesFamiliares,
          alergias: datos.alergias,
          consumoTabaco: datos.consumoTabaco,
          consumoAlcohol: datos.consumoAlcohol,
          otrasSustancias: datos.otrasSustancias,
          actividadFisica: datos.actividadFisica,
          medicacionHabitual: datos.medicacionHabitual,
        },
      });
      await this.auditoria.registrar({
        modulo: MODULO,
        accion: 'crear',
        idEntidad: nuevaHistoria.idHistoria,
        idPaciente,
        entidad: 'historia_clinica',
        descripcion: `Abrir historia ${nuevaHistoria.numeroHistoria}`,
        valorNuevo: datos,
      });
      return aDetalle(nuevaHistoria);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('El paciente ya tiene historia clínica');
      }
      throw error;
    }
  }

  async actualizar(idPaciente: number, datos: HistoriaDatos): Promise<HistoriaDetalle> {
    await this.exigirPaciente(idPaciente);
    const historiaExistente = await this.prisma.historiaClinica.findUnique({
      where: { idUsuario: idPaciente },
    });
    if (!historiaExistente) {
      throw new NotFoundException(
        `El paciente con ID ${idPaciente} no tiene una historia clínica para actualizar`,
      );
    }

    // Sin cambios: no se escribe nada ni se registra en la auditoría.
    const cambiados = (Object.keys(datos) as (keyof HistoriaDatos)[]).filter(
      (campo) => datos[campo] !== historiaExistente[campo],
    );
    if (cambiados.length === 0) {
      return aDetalle(historiaExistente);
    }

    const historiaActualizada = await this.prisma.historiaClinica.update({
      where: { idUsuario: idPaciente },
      data: {
        antecedentesPersonales: datos.antecedentesPersonales,
        antecedentesQuirurgicos: datos.antecedentesQuirurgicos,
        antecedentesFamiliares: datos.antecedentesFamiliares,
        alergias: datos.alergias,
        consumoTabaco: datos.consumoTabaco,
        consumoAlcohol: datos.consumoAlcohol,
        otrasSustancias: datos.otrasSustancias,
        actividadFisica: datos.actividadFisica,
        medicacionHabitual: datos.medicacionHabitual,
      },
    });

    await this.auditoria.registrar({
      modulo: MODULO,
      accion: 'actualizar',
      idEntidad: historiaActualizada.idHistoria,
      idPaciente,
      entidad: 'historia_clinica',
      descripcion: `Editar historia ${historiaActualizada.numeroHistoria}`,
      valorAnterior: Object.fromEntries(cambiados.map((c) => [c, historiaExistente[c]])),
      valorNuevo: Object.fromEntries(cambiados.map((c) => [c, datos[c]])),
    });
    return aDetalle(historiaActualizada);
  }
}
