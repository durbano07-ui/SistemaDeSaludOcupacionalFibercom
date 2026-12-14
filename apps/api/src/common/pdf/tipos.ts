import type { Content, createPdf } from 'pdfmake';

// Tipos de pdfmake que @types/pdfmake no exporta desde el paquete principal: se derivan de
// Content para no depender de la ruta interna 'pdfmake/interfaces'.

export type { Content, TableCell } from 'pdfmake';
export type TDocumentDefinitions = Parameters<typeof createPdf>[0];

type Con<K extends string> = Extract<Content, Record<K, unknown>>;

export type ContentText = Con<'text'>;
export type ContentStack = Con<'stack'>;
export type ContentCanvas = Con<'canvas'>;
export type ContentImage = Con<'image'>;
export type ContentTable = Con<'table'>;
export type CustomTableLayout = Exclude<ContentTable['layout'], string | undefined>;
