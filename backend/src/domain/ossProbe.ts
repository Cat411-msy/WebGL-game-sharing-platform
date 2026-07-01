export const buildOssProbeKey = (id: string, timestamp = Date.now()) =>
  `game-zips/probes/${timestamp}-${id}/source.zip`;
