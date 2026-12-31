export default function Button({
  variant = 'primary', size = 'md', loading = false, icon: Icon, iconRight: IconRight,
  block = false, iconOnly = false, className = '', children, disabled, type = 'button', ...props
}) {
  const cls = [
    'btn',
    variant !== 'primary' && `btn-${variant}`,
    size !== 'md' && `btn-${size}`,
    block && 'btn-block',
    iconOnly && 'btn-icon',
    className,
  ].filter(Boolean).join(' ')
  const iconSize = size === 'sm' ? 15 : 17
  return (
    <button type={type} className={cls} disabled={disabled || loading} {...props}>
      {loading ? <span className="spinner" aria-hidden /> : Icon && <Icon size={iconSize} aria-hidden />}
      {children}
      {!loading && IconRight && <IconRight size={iconSize} aria-hidden />}
    </button>
  )
}
