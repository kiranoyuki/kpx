/** The patient app: the clinic's own host without `clinic.`, or its port in development. */
export function patientSite(): string {
  const { protocol, hostname, host } = window.location
  return host.startsWith('clinic.') ? `${protocol}//${host.slice('clinic.'.length)}` : `${protocol}//${hostname}:${import.meta.env.VITE_PATIENT_PORT ?? '5174'}`
}
