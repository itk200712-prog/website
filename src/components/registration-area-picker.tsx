"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, MapPin, Search } from 'lucide-react';
import { useLang } from '@/lib/i18n';
import { REGISTRATION_AREAS, type RegistrationArea } from '@/lib/registration-areas';

/** Searchable, keyboard-operable area field. Submitted values are selections,
 * never free text. Native form validity and the server's allowlist still apply. */
export function RegistrationAreaPicker({ id, name = 'area', describedBy }: { id: string; name?: string; describedBy?: string }) {
  const { lang } = useLang();
  const si = lang === 'si';
  const uid = useId();
  const listId = `registration-area-list-${uid}`;
  const errorId = `${listId}-error`;
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [value, setValue] = useState<RegistrationArea | ''>('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [invalid, setInvalid] = useState(false);
  const [position, setPosition] = useState<CSSProperties | null>(null);
  const filtered = REGISTRATION_AREAS.filter(area => area.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const activeIndex = Math.min(active, Math.max(0, filtered.length - 1));
  const validationMessage = si ? 'ලැයිස්තුවෙන් ඔබගේ ප්‍රදේශය තෝරන්න.' : 'Please select your area from the list.';

  useEffect(() => { input.current?.setCustomValidity(value ? '' : validationMessage); }, [value, validationMessage]);

  // A portal avoids clipping by the rounded/animated glass auth shell. Reposition
  // on scrolling, screen rotation and mobile visual-keyboard viewport changes.
  useLayoutEffect(() => {
    if (!open) { setPosition(null); return; }
    function place() {
      const rect = input.current?.getBoundingClientRect();
      if (!rect) return;
      const viewport = window.visualViewport;
      const leftEdge = (viewport?.offsetLeft ?? 0) + 12;
      const topEdge = viewport?.offsetTop ?? 0;
      const width = Math.min(rect.width, (viewport?.width ?? window.innerWidth) - 24);
      const below = topEdge + (viewport?.height ?? window.innerHeight) - rect.bottom - 12;
      const above = rect.top - topEdge - 12;
      const down = below >= 230 || below >= above;
      const maxHeight = Math.max(90, Math.min(348, (down ? below : above) - 4));
      setPosition({
        position: 'fixed', width, maxHeight,
        left: Math.max(leftEdge, Math.min(rect.left, leftEdge + (viewport?.width ?? window.innerWidth) - width - 24)),
        ...(down ? { top: rect.bottom + 8 } : { bottom: window.innerHeight - rect.top + 8 }),
      });
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    const observer = new ResizeObserver(place);
    if (root.current) observer.observe(root.current);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
      observer.disconnect();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      const target = event.target as Node;
      if (!root.current?.contains(target) && !popup.current?.contains(target)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  useEffect(() => {
    if (!open || !list.current) return;
    const option = list.current.children[activeIndex] as HTMLElement | undefined;
    if (!option) return;
    const box = list.current;
    if (option.offsetTop < box.scrollTop) box.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = option.offsetTop + option.offsetHeight - box.clientHeight;
  }, [open, activeIndex, query, position?.maxHeight]);

  function expand() {
    if (open) return;
    setQuery(value ? '' : query);
    setActive(value ? REGISTRATION_AREAS.indexOf(value) : 0);
    setOpen(true);
  }
  function choose(area: RegistrationArea) {
    setValue(area); setQuery(''); setInvalid(false);
    input.current?.setCustomValidity('');
    input.current?.focus();
    setOpen(false);
  }
  function keyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) expand();
      else setActive(index => Math.max(0, Math.min(filtered.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))));
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (filtered[activeIndex]) choose(filtered[activeIndex]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault(); setOpen(false);
    } else if (event.key === 'Tab') setOpen(false);
  }

  return <div ref={root} className="registration-area-picker">
    <div className={`auth-control registration-area-control${open ? ' is-open' : ''}${value ? ' has-value' : ''}`}>
      <span className="auth-control-icon" aria-hidden="true">{open ? <Search size={18} /> : <MapPin size={18} />}</span>
      <input ref={input} id={id} type="text" role="combobox" aria-autocomplete="list" aria-haspopup="listbox"
        aria-expanded={open} aria-controls={open ? listId : undefined} aria-activedescendant={open && filtered.length ? `${listId}-${activeIndex}` : undefined}
        aria-required="true" aria-invalid={invalid || undefined} aria-describedby={[describedBy, invalid ? errorId : ''].filter(Boolean).join(' ')}
        required={!value} autoComplete="off" spellCheck={false}
        value={open ? query : value || query} placeholder={open ? (si ? 'ප්‍රදේශයේ නම සොයන්න…' : 'Search your area…') : (si ? 'ප්‍රදේශය තෝරන්න…' : 'Select your Area…')}
        onFocus={expand} onClick={expand} onKeyDown={keyDown}
        onChange={event => { setQuery(event.target.value); setValue(''); setActive(0); setOpen(true); }}
        onBlur={event => { if (!root.current?.contains(event.relatedTarget) && !popup.current?.contains(event.relatedTarget)) setOpen(false); }}
        onInvalid={event => { event.preventDefault(); setInvalid(true); expand(); input.current?.focus(); }}
        className="field auth-input has-leading-icon has-trailing-action registration-area-input" />
      <button type="button" tabIndex={-1} className="registration-area-toggle" aria-label={si ? 'ප්‍රදේශ ලැයිස්තුව විවෘත හෝ වසන්න' : 'Toggle area list'}
        aria-expanded={open} aria-controls={open ? listId : undefined} onMouseDown={event => event.preventDefault()}
        onClick={() => { input.current?.focus(); if (open) setOpen(false); else expand(); }}>
        {value && !open ? <Check size={16} className="registration-area-selected-check" /> : <ChevronDown size={17} className={open ? 'is-rotated' : ''} />}
      </button>
    </div>
    <input type="hidden" name={name} value={value} />
    {invalid && <p id={errorId} role="alert" className="registration-area-error">{validationMessage}</p>}
    {open && typeof document !== 'undefined' && createPortal(
      <div ref={popup} className="registration-area-popup" style={position ?? { position: 'fixed', visibility: 'hidden' }}>
        <div className="registration-area-popup-heading"><span><MapPin size={13} />{si ? 'ඔබගේ ප්‍රදේශය' : 'Your local area'}</span><span role="status" aria-live="polite">{filtered.length} {si ? 'ප්‍රදේශ' : 'areas'}</span></div>
        <ul ref={list} id={listId} role="listbox" aria-label={si ? 'ප්‍රදේශ' : 'Areas'} className="registration-area-options">
          {filtered.map((area, index) => <li key={area} id={`${listId}-${index}`} role="option" aria-selected={area === value}
            data-active={index === activeIndex ? 'true' : undefined} className="registration-area-option"
            onMouseDown={event => event.preventDefault()} onClick={() => choose(area)}>
            <span className="registration-area-option-icon" aria-hidden="true"><MapPin size={14} /></span>
            <span className="registration-area-option-name">{area}</span>
            {area === value && <Check size={16} className="registration-area-option-check" aria-hidden="true" />}
          </li>)}
        </ul>
        {filtered.length === 0 && <div className="registration-area-empty" role="status"><Search size={22} /><p>{si ? 'ගැළපෙන ප්‍රදේශයක් හමු වුණේ නැහැ.' : 'No matching areas found.'}</p><button type="button" onMouseDown={event => event.preventDefault()} onClick={() => { setQuery(''); setActive(0); input.current?.focus(); }}>{si ? 'සියලු ප්‍රදේශ පෙන්වන්න' : 'Show all areas'}</button></div>}
        <div className="registration-area-popup-footer"><span aria-hidden="true">↑ ↓</span>{si ? 'තෝරාගැනීමට ප්‍රදේශය ඔබන්න' : 'Click an area or press Enter'}<Check size={12} aria-hidden="true" /></div>
      </div>, document.body)}
  </div>;
}
