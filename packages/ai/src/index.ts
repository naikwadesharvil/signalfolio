export type AiProviderKind = 'mock' | 'ollama' | 'hosted';

export interface AiProviderStatus {
  active: AiProviderKind;
  ollamaReachable: boolean;
  hostedEnabled: boolean;
}
