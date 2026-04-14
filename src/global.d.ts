declare module '*.cjs' {
  const value: any
  export default value
}

declare global {
  interface Window {
    chrome: any
  }
}

export {}
