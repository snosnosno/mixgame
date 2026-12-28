import { useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * False in the server's HTML and until React listens on the page. What is picked in a form before that
 * is put back by React without a word, so controls stay disabled until it is true.
 */
export const useHydrated = () => useSyncExternalStore(never, () => true, () => false);
