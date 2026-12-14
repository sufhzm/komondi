export function isMoroccanPhone(phone: string): boolean {
  return /^0[5-7]\d{8}$/.test(phone);
}
