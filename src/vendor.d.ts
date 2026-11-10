// meshoptimizer ships no typings for its pure-JS reference decoder; same API as meshopt_decoder.
declare module 'meshoptimizer/meshopt_decoder_reference.js' {
  export const MeshoptDecoder: {
    ready: Promise<void>;
    decodeVertexBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array, filter?: string): void;
    decodeIndexBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array): void;
  };
}
