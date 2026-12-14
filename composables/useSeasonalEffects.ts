import { useListenerPreferencesStore } from '~/stores/listenerPreferences';
import { shouldShowWinter, millisecondsUntilNextDay } from '~/utils/seasonal-effects.mjs';

/** Mount once in the app shell; never touch the audio or routing state. */
export function useSeasonalEffects() {
  const preferences = useListenerPreferencesStore();
  const ready = ref(false);
  const date = shallowRef(new Date());
  const visible = ref(false);
  const systemReduceMotion = ref(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let media: MediaQueryList | undefined;

  const refresh = () => {
    if (timer !== undefined) clearTimeout(timer);
    date.value = new Date();
    visible.value = !document.hidden;
    if (visible.value) timer = setTimeout(refresh, millisecondsUntilNextDay(date.value));
  };
  const updateMotion = () => { systemReduceMotion.value = Boolean(media?.matches); };

  onMounted(() => {
    preferences.hydrate();
    media = window.matchMedia('(prefers-reduced-motion: reduce)');
    updateMotion();
    media.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    refresh();
    ready.value = true;
  });
  onBeforeUnmount(() => {
    if (timer !== undefined) clearTimeout(timer);
    media?.removeEventListener('change', updateMotion);
    if (import.meta.client) {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    }
  });

  const winter = computed(() => ready.value && shouldShowWinter({
    date: date.value, enabled: preferences.seasonalEffects,
    reduceMotion: preferences.reduceMotion, systemReduceMotion: systemReduceMotion.value,
  }));
  return { winter, visible };
}
