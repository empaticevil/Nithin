import { useEffect, useState } from 'react';

interface WelcomeIntroProps {
  open: boolean;
  onEnter: () => void;
}

export function WelcomeIntro({ open, onEnter }: WelcomeIntroProps) {
  const [exiting, setExiting] = useState(false);
  const [mounted, setMounted] = useState(open);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setExiting(false);
    }
  }, [open]);

  useEffect(() => {
    if (!mounted || exiting) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        triggerExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const triggerExit = () => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(() => {
      setMounted(false);
      onEnter();
    }, 600);
  };

  if (!mounted) return null;

  return (
    <div
      id="br-second-intro"
      className={exiting ? 'br-second-exit' : 'br-second-show'}
      role="dialog"
      aria-modal="true"
      aria-label="BriefReady welcome"
    >
      {!videoFailed && (
        <video
          className="br-second-video"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
          onError={() => setVideoFailed(true)}
        >
          <source
            src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260613_180732_a54afbf6-b30d-470e-861f-669871f09f67.mp4"
            type="video/mp4"
          />
        </video>
      )}
      <div className="br-second-overlay" aria-hidden="true" />
      <div className="br-second-lines" aria-hidden="true" />
      <div className="br-second-inner">
        <div className="br-second-label">Think clearly · Build confidently</div>
        <h2>
          Every great project
          <br />
          begins with clarity.
        </h2>
        <p className="br-second-copy">
          BriefReady turns scattered client requests into structured project briefs, helping you see what is
          confirmed, what needs clarification, and what decisions come next.
        </p>
        <p className="br-second-quote">
          &ldquo;No assumptions. No missed details. Just a clearer path from the first request to the finished
          work.&rdquo;
        </p>
        <button className="br-second-cta" id="br-second-enter" type="button" onClick={triggerExit}>
          Enter BriefReady&nbsp; ↗
        </button>
        <button className="br-second-skip" id="br-second-skip" type="button" onClick={triggerExit}>
          Skip welcome
        </button>
      </div>
      <div className="br-second-foot">BriefReady · Clarity before creation</div>
    </div>
  );
}
