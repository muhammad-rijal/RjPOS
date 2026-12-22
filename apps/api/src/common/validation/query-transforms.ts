import { Transform } from 'class-transformer';

/**
 * Query string selalu datang sebagai string ("true" / "1" / "false" / "0").
 * Dekorator ini mengubahnya menjadi boolean agar lolos @IsBoolean() dan
 * agar service tidak salah menganggap string "false" sebagai truthy.
 * Nilai lain dibiarkan apa adanya supaya validator yang menolaknya.
 */
export function QueryBoolean(): PropertyDecorator {
  return Transform(({ value }) => {
    if (value === undefined || value === null || value === '') return undefined;
    if (value === true || value === 'true' || value === '1' || value === 1) return true;
    if (value === false || value === 'false' || value === '0' || value === 0) return false;
    return value;
  });
}
