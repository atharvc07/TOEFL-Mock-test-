import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["@prisma/client", "@huggingface/transformers", "onnxruntime-node", "msedge-tts"],
  devIndicators: false,
  // Recordings must start exactly once; development double-mounting would start them twice.
  reactStrictMode: false,
};
export default config;
