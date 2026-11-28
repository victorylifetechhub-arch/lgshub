export const CURRENCIES = [
  { code: 'NGN', symbol: '₦', name: 'Nigerian Naira', rateFromNGN: 1 },
  { code: 'USD', symbol: '$', name: 'US Dollar', rateFromNGN: 0.00065 },
  { code: 'GBP', symbol: '£', name: 'British Pound', rateFromNGN: 0.00051 },
  { code: 'EUR', symbol: '€', name: 'Euro', rateFromNGN: 0.00060 },
  { code: 'GHS', symbol: '₵', name: 'Ghanaian Cedi', rateFromNGN: 0.0102 },
  { code: 'KES', symbol: 'KSh', name: 'Kenyan Shilling', rateFromNGN: 0.084 },
  { code: 'ZAR', symbol: 'R', name: 'South African Rand', rateFromNGN: 0.0118 },
  { code: 'CAD', symbol: 'CA$', name: 'Canadian Dollar', rateFromNGN: 0.00090 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', rateFromNGN: 0.00099 },
  { code: 'AED', symbol: 'AED', name: 'UAE Dirham', rateFromNGN: 0.00239 },
  { code: 'XOF', symbol: 'CFA', name: 'West African CFA', rateFromNGN: 0.393 },
  { code: 'XAF', symbol: 'FCFA', name: 'Central African CFA', rateFromNGN: 0.393 },
  { code: 'EGP', symbol: 'E£', name: 'Egyptian Pound', rateFromNGN: 0.0318 },
  { code: 'RWF', symbol: 'RF', name: 'Rwandan Franc', rateFromNGN: 0.89 },
  { code: 'TZS', symbol: 'TSh', name: 'Tanzanian Shilling', rateFromNGN: 1.72 },
  { code: 'UGX', symbol: 'USh', name: 'Ugandan Shilling', rateFromNGN: 2.41 },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', rateFromNGN: 0.0548 },
  { code: 'CNY', symbol: '¥', name: 'Chinese Yuan', rateFromNGN: 0.0047 },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', rateFromNGN: 0.099 }
];

export function formatCurrency(amountInNGN, currencyCode) {
  const currency = CURRENCIES.find((c) => c.code === currencyCode) || CURRENCIES[0];
  const converted = amountInNGN * currency.rateFromNGN;
  const decimals = ['NGN', 'JPY', 'XOF', 'XAF', 'RWF', 'TZS', 'UGX'].includes(currency.code) ? 0 : 2;

  return `${currency.symbol}${converted.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}
