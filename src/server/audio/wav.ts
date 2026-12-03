const HEADER_BYTES = 44;
const BYTES_PER_SAMPLE = 2;

/** PCM 16-bit mono WAV. Τα δείγματα είναι από -1 έως 1 και κόβονται αν ξεφύγουν. */
export function encodeWavMono16(
  samples: Float32Array,
  sampleRate: number,
): Buffer {
  const dataBytes = samples.length * BYTES_PER_SAMPLE;
  const buffer = Buffer.alloc(HEADER_BYTES + dataBytes);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(HEADER_BYTES - 8 + dataBytes, 4);
  buffer.write("WAVEfmt ", 8, "ascii");
  buffer.writeUInt32LE(16, 16); // μέγεθος του fmt chunk
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * BYTES_PER_SAMPLE, 28);
  buffer.writeUInt16LE(BYTES_PER_SAMPLE, 32);
  buffer.writeUInt16LE(BYTES_PER_SAMPLE * 8, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(
      Math.round(clamped * 32_767),
      HEADER_BYTES + i * BYTES_PER_SAMPLE,
    );
  }
  return buffer;
}
