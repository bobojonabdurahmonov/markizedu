
import { useEffect, useState } from "react";

export default function ChristmasDecor({ snowEnabled = true }) {
  const [snowflakes, setSnowflakes] = useState([]);
  const [icicles, setIcicles] = useState([]);

  useEffect(() => {
    setSnowflakes(
      Array.from({ length: 65 }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        size: Math.random() * 6 + 3,
        duration: Math.random() * 10 + 7,
        delay: Math.random() * -15,
        drift: Math.random() * 100 - 50,
      }))
    );

    setIcicles(
      Array.from({ length: 45 }, (_, i) => ({
        id: i,
        left: (i / 45) * 100,
        height: Math.random() * 24 + 12,
        width: Math.random() * 7 + 4,
      }))
    );
  }, []);

  return (
    <div className="christmas-decor">
      {snowEnabled && (
        <div className="snowfall">
          {snowflakes.map((flake) => (
            <span
              key={flake.id}
              className="snowflake"
              style={{
                left: `${flake.left}%`,
                width: `${flake.size}px`,
                height: `${flake.size}px`,
                animationDuration: `${flake.duration}s`,
                animationDelay: `${flake.delay}s`,
                "--drift": `${flake.drift}px`,
              }}
            />
          ))}
        </div>
      )}

      <div className="auth-icicles">
        {icicles.map((icicle) => (
          <span
            key={icicle.id}
            className="auth-icicle"
            style={{
              left: `${icicle.left}%`,
              height: `${icicle.height}px`,
              width: `${icicle.width}px`,
            }}
          />
        ))}
      </div>

      <div className="auth-christmas-lights">
        {Array.from({ length: 12 }, (_, i) => (
          <span key={i} style={{ "--i": i }} />
        ))}
      </div>

      <div className="auth-christmas-tree">
        <div className="auth-tree-star">⭐</div>
        <div className="auth-tree-icon">🎄</div>
        <div className="auth-tree-gifts">🎁 🎁</div>
      </div>
    </div>
  );
}
