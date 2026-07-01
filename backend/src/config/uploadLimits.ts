const DEFAULT_IMAGE_UPLOAD_MAX_BYTES = 20 * 1024 * 1024;

const parsePositiveInteger = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
};

export const imageUploadMaxBytes = parsePositiveInteger(
  process.env.MAX_IMAGE_UPLOAD_SIZE_BYTES,
  DEFAULT_IMAGE_UPLOAD_MAX_BYTES
);

export const imageUploadMaxMegabytes = Math.ceil(imageUploadMaxBytes / 1024 / 1024);
