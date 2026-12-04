// The downloaded worksheet embeds this same formatter after validating its controls.
export function formatReceipt(code,calls) {
  return code+' / '+calls.join(' ').toUpperCase();
}
