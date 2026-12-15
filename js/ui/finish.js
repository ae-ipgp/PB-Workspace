// What happens when something is ticked off, and when that was the last thing of the semester.
import { semesterComplete } from '../core/model.js';
import { t } from '../i18n/index.js';
import { store } from '../store.js';
import { burst, shower } from './celebrate.js';
import { toast } from './toast.js';
import { openArchiveForm } from './forms.js';

/** Call with the tick button before saving: confetti where it was pressed. */
export function celebrateDone(button) { burst(button); }

/** Call after saving. `wasComplete` is the state before the change; the big moment is only when it newly becomes complete. */
celebrateDone.after = wasComplete => {
  if (wasComplete || !semesterComplete(store.data)) return;
  shower();
  toast(t('toast.allDone'), { label: t('semester.finish'), run: openArchiveForm });
};
