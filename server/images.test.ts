import { describe, expect, test } from 'bun:test';
import { imagePath, imageType, imageUrl } from './images.mjs';

const base = 'https://proj.supabase.co/storage/v1/object/public/bromides/';

describe('imagePath', () => {
  test('reads the path from a site url and round-trips special characters', () => {
    const path = 'floral:flat:L:1/1700000000000.jpg';
    expect(imagePath(imageUrl(path))).toBe(path);
  });

  test('reads the path from a legacy Supabase url', () => {
    expect(imagePath(`${base}floral:flat:L:1/1700000000000.jpg`)).toBe(
      'floral:flat:L:1/1700000000000.jpg'
    );
    expect(imagePath(`${base}floral%3Aflat/1.jpg?download=x`)).toBe('floral:flat/1.jpg');
  });

  test('returns null for other, data, external, and empty urls', () => {
    expect(imagePath(null)).toBeNull();
    expect(imagePath(undefined)).toBeNull();
    expect(imagePath('data:image/jpeg;base64,abc')).toBeNull();
    expect(imagePath('https://cdn.example.com/x.jpg')).toBeNull();
    expect(imagePath('javascript:alert(1)//storage/v1/object/public/bromides/x.jpg')).toBeNull();
    expect(imagePath('https://proj.supabase.co/storage/v1/object/public/other/x.jpg')).toBeNull();
  });

  test('rejects path traversal, absolute paths and malformed encoding', () => {
    for (const path of [
      '../secrets/key.jpg',
      'a/../../b.jpg',
      '%2Fetc/passwd',
      'bad%E0%A4%A.jpg'
    ]) {
      expect(imagePath(base + path)).toBeNull();
      expect(imagePath(`/images/bromides/${path}`)).toBeNull();
    }
  });
});

describe('imageType', () => {
  test('detects supported formats from content and rejects the rest', () => {
    const pad = (bytes: number[]) => Buffer.concat([Buffer.from(bytes), Buffer.alloc(16)]);
    expect(imageType(pad([0xff, 0xd8, 0xff]))).toBe('image/jpeg');
    expect(imageType(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(imageType(Buffer.from('RIFF0000WEBPVP8 '))).toBe('image/webp');
    expect(imageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(imageType(Buffer.alloc(0))).toBeNull();
  });
});
