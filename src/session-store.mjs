import { showcase } from './mode.mjs';
import * as local from './local.mjs';

// Campaign reports live only in this tab. Retain a small, bounded history for retakes.
const clips = new Map();
const temporary = {
  getSetting: async () => null,
  setSetting: async () => {},
  getSessions: async () => [...clips.values()].reverse(),
  getSession: async id => clips.get(id),
  putSession: async item => {
    if (!item.draft) {
      clips.set(item.id, item);
      if (clips.size > 10) clips.delete(clips.keys().next().value);
    }
    return item.rows.length;
  },
  removeSession: async id => clips.delete(id),
};
export const { getSetting, setSetting, getSessions, getSession, putSession, removeSession } =
  showcase ? temporary : local;
export { api, markSaved } from './local.mjs';
