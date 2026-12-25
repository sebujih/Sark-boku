import type { Ack, PickPayload, Settings, Side } from '../../shared/types';

export type ToastTone = 'info' | 'success' | 'error';
export type PushToast = (text: string, tone?: ToastTone) => void;

export interface RoomActions {
  startGame: () => Promise<Ack>;
  skipPreview: () => Promise<Ack>;
  skipReveal: () => Promise<Ack>;
  pick: (payload: PickPayload) => Promise<Ack>;
  vote: (side: Side) => Promise<Ack>;
  updateSettings: (patch: Partial<Settings>) => Promise<Ack>;
  setAudio: (on: boolean) => Promise<Ack>;
  addTopic: (text: string) => Promise<Ack>;
  removeTopic: (id: string) => Promise<Ack>;
  leave: () => Promise<void>;
}
