import { useEffect, useRef } from 'react';
import { fetchSceneArt, isLimitCard } from '../lib/sceneArt';

export default function SceneArt({ src }: { src: string }) {
  const slot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = slot.current!;
    const controller = new AbortController();
    const { signal } = controller;
    let url: string | undefined;

    async function load() {
      const blob = await fetchSceneArt(src, signal);
      if (!blob || signal.aborted) return;
      url = URL.createObjectURL(blob);
      const image = new Image();
      image.alt = '';
      image.className = 'w-full rounded';
      image.src = url;
      await image.decode();
      if (signal.aborted) return;
      if (image.naturalWidth === image.naturalHeight) {
        const canvas = document.createElement('canvas');
        const size = 192;
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(image, 0, 0, size, size);
        if (isLimitCard(ctx.getImageData(0, 0, size, size).data, size)) return;
      }
      element.replaceChildren(image);
    }

    function start() {
      void load().catch(() => {
        // Optional artwork stays hidden on network, CORS, or decode failure.
      }).finally(() => {
        if (url && !element.childElementCount) URL.revokeObjectURL(url);
      });
    }

    const observer = new IntersectionObserver(entries => {
      if (!signal.aborted && entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        start();
      }
    }, { rootMargin: '300px' });
    observer.observe(element);
    return () => {
      observer.disconnect();
      controller.abort();
      element.replaceChildren();
      if (url) URL.revokeObjectURL(url);
    };
  }, [src]);

  return <div ref={slot} />;
}
