export const formatAddress = (address: string, visibleCharacters = 4): string => {
  if (address.length <= visibleCharacters * 2 + 1) {
    return address;
  }

  return `${address.slice(0, visibleCharacters)}…${address.slice(-visibleCharacters)}`;
};
