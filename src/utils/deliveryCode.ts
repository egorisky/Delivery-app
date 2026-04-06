/** ארבע ספרות — לאותו פורמט כמו בפרסום משלוח רגיל */
export function generateDeliveryPinCode(): string {
  return Math.floor(1000 + Math.random() * 9000).toString();
}

/**
 * PIN shown to the recipient is usually `deliveryCode`. Some flows may set `verificationPin`;
 * if both exist, prefer `deliveryCode` when it is exactly 4 digits so the driver matches the UI.
 */
export function getExpectedPinDigits(delivery: {
  deliveryCode?: string | number | null;
  verificationPin?: string | number | null;
}): string {
  const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '');
  const dc = digits(delivery.deliveryCode);
  const vp = digits(delivery.verificationPin);
  if (dc.length === 4) return dc;
  if (vp.length === 4) return vp;
  return dc || vp;
}
