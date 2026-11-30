// Vitest setupFiles: her entegrasyon testinden sonra, o testte üretilen tüm hata yanıtlarını denetler.
import { afterEach, beforeEach } from 'vitest';
import {
  kayitKuyruguTemizle,
  kayitliHataYanitlariniDenetle,
} from '../helpers/otomatik-hata-denetimi.js';

beforeEach(() => {
  kayitKuyruguTemizle();
});

afterEach(() => {
  kayitliHataYanitlariniDenetle();
});
