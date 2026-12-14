import React from 'react';
import { Cpu } from 'lucide-react';

interface BrandProps {
  size?: 'sm' | 'lg';
}

/** The AgentEval mark. One component, so the sidebar and the landing page always match. */
export const Brand: React.FC<BrandProps> = ({ size = 'sm' }) => {
  const large = size === 'lg';
  return (
    <div className="flex items-center gap-3">
      <div
        className={`${large ? 'w-12 h-12 rounded-xl' : 'w-9 h-9 rounded-lg'} bg-indigo-600 flex items-center justify-center shrink-0`}
      >
        <Cpu className={large ? 'w-6 h-6 text-white' : 'w-5 h-5 text-white'} />
      </div>
      <div>
        <span className={`block font-semibold tracking-tight text-white ${large ? 'text-2xl' : 'text-lg'}`}>
          AgentEval
        </span>
                <p className={`text-slate-400 ${large ? 'text-sm' : 'text-xs'}`}>
          Agent evaluation and testing platform
        </p>
      </div>
    </div>
  );
};
