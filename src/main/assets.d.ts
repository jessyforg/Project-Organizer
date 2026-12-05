/** Files imported as data URLs, built into the main bundle (no extra installer file). */
declare module '*.png?inline' {
  const dataUrl: string;
  export default dataUrl;
}
