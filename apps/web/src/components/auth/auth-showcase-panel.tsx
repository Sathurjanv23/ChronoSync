'use client';

import { ProductShowcaseCarousel } from '@/components/showcase/product-showcase-carousel';

export function AuthShowcasePanel() {
  return (
    <ProductShowcaseCarousel
      testId="auth-showcase-panel"
      stageClassName="h-[300px] max-w-[340px]"
      showDescription
      className="hidden gap-6 border-r border-[#DCE4E1] bg-[#F8FAF9] px-10 py-12 lg:flex"
    />
  );
}
