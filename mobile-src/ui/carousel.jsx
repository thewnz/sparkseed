import { useCallback, useEffect, useRef, useState } from 'react';
import useEmblaCarousel from 'embla-carousel-react';
import { Icon } from '../icons.jsx';

export function SparkCarousel({
  items = [],
  activeIndex = 0,
  onIndexChange,
  renderSlide,
  renderThumb,
  showDots = true,
  showArrows = true,
  className = '',
}) {
  const safeInitial = items.length
    ? Math.max(0, Math.min(activeIndex, items.length - 1))
    : 0;

  const [emblaRef, emblaApi] = useEmblaCarousel({
    loop: false,
    align: 'start',
    startIndex: safeInitial,
  });

  // Starting at the first slide needs no transform, so the carousel can measure after the first paint.
  const viewportRef = useRef(null);
  const [deferStart] = useState(safeInitial === 0);
  useEffect(() => {
    if (!deferStart) return undefined;
    let timer;
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => emblaRef(viewportRef.current), 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      emblaRef(null);
    };
  }, [deferStart, emblaRef]);

  const [selectedIndex, setSelectedIndex] = useState(safeInitial);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(items.length > 1);
  const onIndexChangeRef = useRef(onIndexChange);
  const externalIndexRef = useRef(activeIndex);

  onIndexChangeRef.current = onIndexChange;
  externalIndexRef.current = activeIndex;

  const syncFromApi = useCallback(api => {
    if (!api) return;
    const idx = api.selectedScrollSnap();
    setSelectedIndex(idx);
    setCanPrev(api.canScrollPrev());
    setCanNext(api.canScrollNext());
    if (idx !== externalIndexRef.current) {
      onIndexChangeRef.current?.(idx);
    }
  }, []);

  useEffect(() => {
    if (!emblaApi) return undefined;
    const onSelect = () => syncFromApi(emblaApi);
    const onReInit = () => {
      setCanPrev(emblaApi.canScrollPrev());
      setCanNext(emblaApi.canScrollNext());
      setSelectedIndex(emblaApi.selectedScrollSnap());
    };
    onReInit();
    emblaApi.on('select', onSelect);
    emblaApi.on('reInit', onReInit);
    return () => {
      emblaApi.off('select', onSelect);
      emblaApi.off('reInit', onReInit);
    };
  }, [emblaApi, syncFromApi]);

  useEffect(() => {
    if (!emblaApi || !items.length) return;
    const clamped = Math.max(0, Math.min(activeIndex, items.length - 1));
    if (emblaApi.selectedScrollSnap() !== clamped) {
      emblaApi.scrollTo(clamped);
    }
    setSelectedIndex(clamped);
  }, [emblaApi, activeIndex, items.length]);

  const scrollPrev = useCallback(() => emblaApi?.scrollPrev(), [emblaApi]);
  const scrollNext = useCallback(() => emblaApi?.scrollNext(), [emblaApi]);
  const scrollTo = useCallback(
    idx => {
      emblaApi?.scrollTo(idx);
      setSelectedIndex(idx);
      onIndexChangeRef.current?.(idx);
    },
    [emblaApi],
  );

  const handleKeyDown = useCallback(
    event => {
      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        scrollPrev();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        scrollNext();
      }
    },
    [scrollPrev, scrollNext],
  );

  return (
    <div
      className={['ss-carousel', className].filter(Boolean).join(' ')}
      role="region"
      aria-roledescription="carousel"
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      <div className="ss-carousel-viewport" ref={deferStart ? viewportRef : emblaRef}>
        <div className="ss-carousel-track">
          {items.map((item, idx) => (
            <div
              key={item?.id ?? idx}
              className="ss-carousel-slide"
              aria-current={idx === selectedIndex ? 'true' : undefined}
            >
              {renderSlide ? renderSlide(item, idx) : item}
            </div>
          ))}
        </div>
      </div>

      {items.length > 1 && (showArrows || showDots) && (
        <div className="ss-carousel-controls">
          {showArrows && (
            <button
              type="button"
              className="quiet icon-only-btn ss-carousel-arrow"
              disabled={!canPrev}
              aria-label="上一页"
              onClick={scrollPrev}
            >
              <Icon name="chevronLeft" />
            </button>
          )}

          {showDots && (
            <div className="ss-carousel-dots" role="tablist" aria-label="幻灯片导航">
              {items.map((item, idx) => (
                <button
                  key={item?.id ?? idx}
                  type="button"
                  role="tab"
                  aria-selected={idx === selectedIndex}
                  aria-label={`第 ${idx + 1} 项`}
                  className="ss-carousel-dot"
                  data-active={idx === selectedIndex || undefined}
                  onClick={() => scrollTo(idx)}
                />
              ))}
            </div>
          )}

          {showArrows && (
            <button
              type="button"
              className="quiet icon-only-btn ss-carousel-arrow"
              disabled={!canNext}
              aria-label="下一页"
              onClick={scrollNext}
            >
              <Icon name="chevronRight" />
            </button>
          )}
        </div>
      )}

      {renderThumb && items.length > 1 && (
        <div className="ss-carousel-thumbs" role="tablist" aria-label="缩略图导航">
          {items.map((item, idx) => (
            <button
              key={item?.id ?? idx}
              type="button"
              role="tab"
              aria-selected={idx === selectedIndex}
              className="ss-carousel-thumb"
              data-active={idx === selectedIndex || undefined}
              onClick={() => scrollTo(idx)}
            >
              {renderThumb(item, idx, idx === selectedIndex)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
