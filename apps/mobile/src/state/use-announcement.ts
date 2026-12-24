import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

/**
 * Has VoiceOver read out something that changed on screen. TalkBack does this by itself for views
 * with `accessibilityLiveRegion`, which iOS does not have.
 */
export function announce(text: string) {
  if (Platform.OS === 'ios')
    AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: true });
}

/**
 * Announces `text` whenever it changes, but not what is there from the start; with a `subject` only
 * when that changes, as the same news can come in another language.
 */
export function useAnnouncement(text: string | null, subject: unknown = text) {
  const last = useRef(subject);
  useEffect(() => {
    if (last.current === subject) return;
    last.current = subject;
    if (text) announce(text);
  }, [text, subject]);
}
