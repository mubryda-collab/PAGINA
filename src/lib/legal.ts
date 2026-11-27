import legal from '../data/legal.json';
const pick = (v: string, label: string) => (v && v.trim() ? v.trim() : `[COMPLETAR: ${label}]`);
export const L = {
  responsable: pick(legal.responsable, 'nombre completo o razón social del responsable'),
  domicilio: pick(legal.domicilio, 'domicilio del responsable'),
  correo: pick(legal.correo, 'correo de contacto'),
  hasEmail: !!legal.correo?.trim(),
};
