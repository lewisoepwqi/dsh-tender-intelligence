window.__ModuleLoader__.load({
  id: '@local/dsh-p2-ui-spike',
  factory: require => {
    const React = require('react')
    const inject = ['slots']

    function SpikePage(props) {
      if (props.view === 'summary') {
        return React.createElement('span', null, 'P2 首次使用伴生页技术验证')
      }
      return React.createElement(
        'section',
        { style: { padding: '24px', maxWidth: '720px' } },
        React.createElement('h2', null, '招投标助手'),
        React.createElement('p', null, 'P2 原生伴生页 spike 已加载。'),
        React.createElement('p', null, '这里将承载四步首次使用向导；当前仅验证 DSH 客户端模块加载。'),
        React.createElement('button', { type: 'button', onClick: async () => {
          const response = await fetch('/api/tender-p2-spike', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-dsh-tender-spike': '1' },
            body: JSON.stringify({ message: 'P2 authenticated write-channel spike' }),
          })
          const value = await response.json()
          window.alert(JSON.stringify(value))
        } }, '测试认证写通道'),
      )
    }

    function apply(ctx) {
      ctx.effect(() => ctx.slots.inject('plugins.item', () => ctx.slots.register({
        name: 'plugins.item',
        id: 'dsh-p2-ui-spike',
        order: 50,
        label: () => '招投标助手',
      }, SpikePage)), 'dsh-p2-ui-spike:page')
    }

    return { inject, apply }
  },
})
