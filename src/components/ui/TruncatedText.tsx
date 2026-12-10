import { useLayoutEffect, useRef, useState, type ElementType, type HTMLAttributes } from "react";

interface TruncatedTextProps extends HTMLAttributes<HTMLElement> {
  text: string;
  as?: ElementType;
}

export function TruncatedText({ text, as: Tag = "span", className, ...rest }: TruncatedTextProps) {
  const ref = useRef<HTMLElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => setIsOverflowing(el.scrollWidth > el.clientWidth);
    update();

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text]);

  return (
    <Tag ref={ref} className={className} title={isOverflowing ? text : undefined} {...rest}>
      {text}
    </Tag>
  );
}
