// Single source of truth for the store's WhatsApp contact number.
// Local format: 0688142233 -> international: +212 688 142 233
export const WHATSAPP_NUMBER = '212688142233';
export const WHATSAPP_DISPLAY = '+212 688 142 233';
export const WHATSAPP_DEFAULT_MESSAGE = 'السلام عليكم، بغيت نستفسر على منتج من KOMONDI.';

export const whatsappLink = (message: string = WHATSAPP_DEFAULT_MESSAGE) =>
  `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
