"use client";
import {useEffect} from 'react';
/** Progressive enhancement: content stays visible without JS/IntersectionObserver. */
export function ScrollReveal(){useEffect(()=>{
 if(!('IntersectionObserver' in window)||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const nodes=[...document.querySelectorAll<HTMLElement>('[data-scroll-reveal]')];
 const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){entry.target.classList.remove('scroll-reveal-waiting');entry.target.classList.add('scroll-reveal-entered');observer.unobserve(entry.target);}},{threshold:0.06,rootMargin:'0px 0px -28px 0px'});
 for(const node of nodes){if(node.getBoundingClientRect().top>innerHeight*.85){node.classList.add('scroll-reveal-waiting');observer.observe(node);}}
 const media=window.matchMedia('(prefers-reduced-motion: reduce)');const reset=()=>{observer.disconnect();nodes.forEach(n=>n.classList.remove('scroll-reveal-waiting'));};media.addEventListener?.('change',reset);
 return()=>{reset();media.removeEventListener?.('change',reset);};
 },[]);return null;}
