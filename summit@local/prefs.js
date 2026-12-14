import { ExtensionPreferences } from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import { preferences } from './preferences.js';

export default class SummitPreferences extends ExtensionPreferences {
  fillPreferencesWindow(window) {
    preferences(window, this.getSettings(), this.path);
  }
}
