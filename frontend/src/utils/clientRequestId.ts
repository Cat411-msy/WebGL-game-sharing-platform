type CryptoWithOptionalUuid = {
  randomUUID?: () => string;
};

export const createClientRequestId = (
  cryptoApi: CryptoWithOptionalUuid = globalThis.crypto
) => {
  if (typeof cryptoApi?.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }

  return `upload-${Date.now()}-${Math.random().toString(36).slice(2)}`;
};
