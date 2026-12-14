export const CJ_CONFIG = {
  BASE_URL: 'https://developers.cjdropshipping.com/api2.0/v1',
  STORE_NAME: 'komondi',
  DEFAULT_CURRENCY: 'MAD',
  // Rounded planning rate; imported product prices can still be edited in the admin.
  USD_TO_MAD: 10,
};

export const getCjHeaders = () => ({ 'Content-Type': 'application/json' });
