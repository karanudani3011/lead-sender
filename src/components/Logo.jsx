const dimensions = {
  sm: { mark: 28, text: 15 },
  md: { mark: 36, text: 18 },
  lg: { mark: 48, text: 22 },
};

export default function Logo({ size = 'md', showText = true }) {
  const scale = dimensions[size] || dimensions.md;

  return (
    <span className={'logo logo-' + size}>
      <img
        className="logo-mark"
        src="/brand/logo-mark.png"
        width={scale.mark}
        height={scale.mark}
        alt=""
        aria-hidden="true"
      />
      {showText && <span className="logo-wordmark" style={{ fontSize: scale.text }}>Quantaq Tech</span>}
    </span>
  );
}
