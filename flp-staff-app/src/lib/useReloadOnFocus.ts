import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useRef } from 'react';

/** Loads the data again when the person comes back to this tab. */
export function useReloadOnFocus(reload: () => unknown) {
  const latest = useRef(reload);
  latest.current = reload;
  const first = useRef(true);

  useFocusEffect(
    useCallback(() => {
      if (!first.current) latest.current();
      first.current = false;
    }, []),
  );
}
