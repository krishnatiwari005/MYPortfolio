'use client';

import { Suspense } from 'react';
import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';

const ResumeViewer = dynamic(() => import('@/components/portfolio/ResumeViewer'), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen bg-[#000d1a] flex items-center justify-center">
      <Loader2 className="w-8 h-8 text-[#00e5ff] animate-spin" />
    </div>
  ),
});

export default function ResumePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#000d1a] flex items-center justify-center">
          <Loader2 className="w-8 h-8 text-[#00e5ff] animate-spin" />
        </div>
      }
    >
      <ResumeViewer />
    </Suspense>
  );
}
