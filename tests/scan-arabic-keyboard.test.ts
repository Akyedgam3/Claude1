import { describe, expect, it } from 'vitest';
import { resolveScan, scanText } from '../src/core';
import { newLedger } from './helpers';

// «الباركود عم ينطبع كود ما عم يقراه القارئ»: القارئ على كيبورد عربي بيكتب حروف عربية بدل الرمز الإنكليزي
describe('قراءة الباركود من قارئ على كيبورد عربي', () => {
  it('بيرجّع الحروف والأرقام الهندية متل ما انطبعت', () => {
    expect(scanText('‘١٢')).toBe('U12');
    expect(scanText('حا-7')).toBe('ph-7');
    expect(scanText('١٢٣٤٥')).toBe('12345');
  });
  it('بيلاقي المادة', () => {
    const { ledger: l } = newLedger();
    l.saveItem({ id: 'a', code: 'U12', name: 'جوال مستعمل', kind: 'stock', unit: 'قطعة', price: 100, priceCurrency: 'SYP' });
    l.saveItem({ id: 'b', code: 'PH-7', name: 'شاشة', kind: 'stock', unit: 'قطعة', price: 100, priceCurrency: 'SYP' });
    l.saveItem({ id: 'c', code: 'م٥٥', name: 'كفر', kind: 'stock', unit: 'قطعة', price: 100, priceCurrency: 'SYP' });
    expect(resolveScan(l.state, '‘12')?.item.id).toBe('a');
    expect(resolveScan(l.state, 'u12')?.item.id).toBe('a');
    expect(resolveScan(l.state, 'حا-7')?.item.id).toBe('b');
    // الرمز العربي بينطبع بدون الحروف العربية
    expect(resolveScan(l.state, '55')?.item.id).toBe('c');
  });
});

// زبون بتركيا: القارئ على كيبورد ويندوز تركي بيكتب ı/İ و* و ç بدل i/I و- و.
describe('قراءة الباركود من قارئ على كيبورد تركي', () => {
  it('بيلاقي المادة', () => {
    const { ledger: l } = newLedger();
    l.saveItem({ id: 'a', code: 'MIC-01', name: 'مايك', kind: 'stock', unit: 'قطعة', price: 100, priceCurrency: 'SYP' });
    l.saveItem({ id: 'b', code: '0007', barcode: 'ip.12', name: 'كفر', kind: 'stock', unit: 'قطعة', price: 100, priceCurrency: 'SYP' });
    expect(resolveScan(l.state, 'MİC*01')?.item.id).toBe('a');
    expect(resolveScan(l.state, 'mıc*01')?.item.id).toBe('a');
    expect(resolveScan(l.state, 'ıpç12')?.item.id).toBe('b');
    expect(resolveScan(l.state, '0007')?.item.id).toBe('b');
  });
});

// جيغا تك: القارئ على كيبورد فرنسي (AZERTY) بيكتب «àààé» بدل «0002»
describe('قراءة الباركود من قارئ على كيبورد فرنسي', () => {
  it('بيلاقي المادة', () => {
    const { ledger: l } = newLedger();
    l.saveItem({ id: 'a', code: '0001', name: 'راوتر', kind: 'stock', unit: 'قطعة', price: 100, priceCurrency: 'SYP' });
    l.saveItem({ id: 'b', code: 'AZ-1290', name: 'كبل', kind: 'stock', unit: 'قطعة', price: 100, priceCurrency: 'SYP' });
    expect(resolveScan(l.state, 'ààà&')?.item.id).toBe('a');
    expect(resolveScan(l.state, 'QW)&éçà')?.item.id).toBe('b');
    expect(resolveScan(l.state, 'qw)&éçà')?.item.id).toBe('b');
  });
});
