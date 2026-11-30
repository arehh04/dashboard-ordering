import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import ConfirmDialog from './ConfirmDialog.vue';

const props = { open: true, title: 'Cancel PO-000001?', body: "This can't be undone.", confirmText: 'Cancel order', keepText: 'Keep order' };

describe('ConfirmDialog', () => {
  it('names what will happen and offers a safe way out', () => {
    const w = mount(ConfirmDialog, { props });
    expect(w.text()).toContain('Cancel PO-000001?');
    expect(w.text()).toContain("This can't be undone.");
    expect(w.text()).toContain('Keep order');
  });

  it('emits confirm or cancel from the buttons, and cancel on Escape', async () => {
    const w = mount(ConfirmDialog, { props });
    await w.get('button[data-confirm]').trigger('click');
    await w.get('button[data-keep]').trigger('click');
    await w.get('dialog').trigger('cancel');
    expect(w.emitted('confirm')).toHaveLength(1);
    expect(w.emitted('cancel')).toHaveLength(2);
  });
});
