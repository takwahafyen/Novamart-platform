import { describe, test, expect } from 'vitest';
import store from '../src/Redux/Store';
import layoutReducer, {
  setOpenCloseSidebar,
  setRightSidebar,
} from '../src/Redux/LayoutReducer';
import languageReducer, { setLanguage } from '../src/Redux/LanguageReducer';

describe('Admin Dashboard Redux Store & Slices', () => {
  test('LayoutReducer initializes with closed sidebars and updates state', () => {
    const initial = layoutReducer(undefined, { type: 'unknown' });
    expect(initial).toEqual({ sidebar: false, rightSidebar: false });

    const openedLeft = layoutReducer(initial, setOpenCloseSidebar(true));
    expect(openedLeft.sidebar).toBe(true);

    const openedRight = layoutReducer(openedLeft, setRightSidebar(true));
    expect(openedRight.rightSidebar).toBe(true);
  });

  test('LanguageReducer defaults to "en" and switches language', () => {
    const initial = languageReducer(undefined, { type: 'unknown' });
    expect(initial).toEqual({ i18LangStatus: 'en' });

    const updated = languageReducer(initial, setLanguage('fr'));
    expect(updated.i18LangStatus).toBe('fr');
  });

  test('Redux store dispatches actions across slices cleanly', () => {
    store.dispatch(setOpenCloseSidebar(true));
    store.dispatch(setLanguage('ar'));

    const state = store.getState();
    expect(state.LayoutReducer.sidebar).toBe(true);
    expect(state.LangReducer.i18LangStatus).toBe('ar');
  });
});
