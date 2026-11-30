import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it } from 'vitest';
import WelcomeStrip from './WelcomeStrip.vue';

describe('WelcomeStrip', () => {
  beforeEach(() => localStorage.clear());

  it('explains the three ways to use the board the first time', () => {
    const text = mount(WelcomeStrip).text();
    expect(text).toContain('Say it to the assistant');
    expect(text).toContain('Drag a card to the next column');
    expect(text).toContain('Click a card for details');
  });

  it('goes away on Got it and stays away next visit', async () => {
    const w = mount(WelcomeStrip);
    await w.get('button').trigger('click');
    expect(w.find('section').exists()).toBe(false);
    expect(mount(WelcomeStrip).find('section').exists()).toBe(false);
  });
});
