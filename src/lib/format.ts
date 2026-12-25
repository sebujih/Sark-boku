export function cls(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/** Şarkının tamamını YouTube Music'te aramak için bağlantı. */
export function ytMusicUrl(title: string, artist: string): string {
  return `https://music.youtube.com/search?q=${encodeURIComponent(`${title} ${artist}`)}`;
}

export function roundLabel(matchCountInRound: number): string {
  if (matchCountInRound === 1) return 'Final';
  if (matchCountInRound === 2) return 'Yarı Final';
  if (matchCountInRound === 4) return 'Çeyrek Final';
  if (matchCountInRound === 8) return 'Son 16';
  return `${matchCountInRound * 2}'li tur`;
}

export function inviteLink(code: string): string {
  return `${window.location.origin}/r/${code}`;
}

export function whatsappInvite(code: string): string {
  const text = `🎧 Şarkı Düellosu oynuyoruz! Tema geliyor, şarkını seçiyorsun, oda oyluyor. Katıl: ${inviteLink(code)} (Oda kodu: ${code})`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback'e düş */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const ERROR_TEXT: Record<string, string> = {
  ROOM_NOT_FOUND: 'Böyle bir oda yok. Kod yanlış olabilir ya da oda kapanmış.',
  ROOM_FULL: 'Oda dolu (en fazla 8 kişi).',
  INVALID_NAME: 'İsmini yazmayı unuttun.',
  INVALID_TOKEN: 'Oturumun sona ermiş, yeniden katılman gerekiyor.',
  NOT_HOST: 'Bunu sadece oda sahibi yapabilir.',
  NOT_IN_ROOM: 'Odada değilsin.',
  BAD_PHASE: 'Bu işlem şu an yapılamaz.',
  NOT_ENOUGH_PLAYERS: 'Başlamak için en az 3 oyuncu gerekli.',
  TOO_MANY_PLAYERS: 'En fazla 8 oyuncuyla oynanabilir.',
  ALREADY_PICKED: 'Seçimini zaten yaptın.',
  SONG_NOT_FOUND: 'Şarkı bulunamadı, tekrar aramayı dene.',
  BAD_SOURCE: 'Bu kesit oynatılamıyor, başka bir şarkı dene.',
  NOT_PICKER: 'Bu düellonun yarışmacısı değilsin.',
  NOT_ELIGIBLE: 'Bu düelloda oy veremezsin.',
  ALREADY_VOTED: 'Oyini zaten kullandın.',
  BAD_VOTE: 'Geçersiz oy.',
  NOTHING_TO_SKIP: 'Geçilecek bir sonuç yok.',
  BAD_SETTING: 'Bu ayar geçerli değil.',
  INVALID_TOPIC: 'Tema en az 2 karakter olmalı.',
  DUPLICATE_TOPIC: 'Bu tema zaten havuzda var.',
  TOPICS_FULL: 'En fazla 20 özel tema ekleyebilirsin.',
  TOPIC_NOT_FOUND: 'Tema bulunamadı.',
  SERVER_FULL: 'Sunucu şu an çok kalabalık, birazdan tekrar dene.',
  TIMEOUT: 'Sunucu yanıt vermedi. Bağlantını kontrol et.',
  INTERNAL: 'Sunucuda bir aksilik oldu, tekrar dene.',
  RATE_LIMITED: 'Çok hızlı arıyorsun, bir saniye nefeslen 🙂',
  SEARCH_FAILED: 'Arama şu an çalışmıyor, birazdan tekrar dene.',
};

export function errorText(code?: string): string {
  if (!code) return 'Bir şeyler ters gitti, tekrar dene.';
  return ERROR_TEXT[code] ?? 'Bir şeyler ters gitti, tekrar dene.';
}
