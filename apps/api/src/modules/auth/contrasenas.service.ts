import { randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { argon2id, argon2Verify } from 'hash-wasm';

/**
 * Parámetros de argon2id (los recomendados por OWASP como mínimo: 19 MiB, t=2, p=1).
 * Se usa hash-wasm (WebAssembly, sin binario nativo) para que funcione en cualquier
 * servidor, aunque su glibc sea antigua. El formato `$argon2id$v=19$...` es el estándar
 * PHC, compatible con los hashes ya guardados.
 */
const OPCIONES = {
  memorySize: 19_456,
  iterations: 2,
  parallelism: 1,
  hashLength: 32,
  outputType: 'encoded',
} as const;

/** Hash y verificación de contraseñas con argon2id. */
@Injectable()
export class ContrasenasService {
  /** Hash con los mismos parámetros, para gastar el mismo tiempo cuando el usuario no existe. */
  private hashFicticio?: Promise<string>;

  hash(contrasena: string): Promise<string> {
    return argon2id({ ...OPCIONES, password: contrasena, salt: randomBytes(16) });
  }

  async verificar(hash: string, contrasena: string): Promise<boolean> {
    try {
      return await argon2Verify({ password: contrasena, hash });
    } catch {
      return false; // hash con formato inválido
    }
  }

  /** Verifica contra un hash ficticio; siempre devuelve false. */
  async verificarFicticio(contrasena: string): Promise<false> {
    this.hashFicticio ??= this.hash(randomBytes(32).toString('base64'));
    await this.verificar(await this.hashFicticio, contrasena);
    return false;
  }
}
