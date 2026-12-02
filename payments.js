'use strict';

window.checkout = async function checkoutWithManualPayments() {
  const note = $('#note')?.value || '';
  window._note = note;

  let instructions;
  try {
    instructions = await api('/api/payment-instructions');
  } catch (error) {
    toast(error.message || 'Payment instructions are unavailable. Please try again.');
    return;
  }

  const paymentMethods = [
    'M-Pesa',
    'Airtel Money',
    'Mixx by Yas',
    'HaloPesa',
    'Bank transfer',
    'Cash on delivery'
  ];

  dlg('Checkout', `<form id="cof">
    <label>Name<input name="n" required autocomplete="name"></label>
    <label>Phone<input name="p" type="tel" required placeholder="0712 345 678" pattern="(\\+?255|0)[67][0-9 ]{8,11}" autocomplete="tel"></label>
    <label>How would you like it?<select name="t" id="ty"><option value="Delivery">Delivery</option><option>Pickup</option><option>Dine-in</option></select></label>
    <div id="dl"><label>Delivery area<select name="z" id="zs">${S.zones.map((z, i) => `<option value="${i}">${z[0]} · ${fmt(z[1])} · ${z[2]}</option>`).join('')}</select></label>
      <label>Address and landmark<input name="a" placeholder="Street, building, near…"></label></div>
    <label>Promo code<input name="c" id="pc" placeholder="WELCOME10"></label>
    <label>Payment<select name="m">${paymentMethods.map(method => `<option>${method}</option>`).join('')}</select></label>
    <p id="payment-help" class="sub" style="margin:0;text-align:left"></p>
    <div class="tot" id="tt"></div>
    <button class="btn">Place order</button>
  </form>`);

  const form = $('#cof');
  const help = $('#payment-help');
  const paymentHelp = method => {
    if (method === 'Cash on delivery') {
      return 'Pay the rider when your order arrives.';
    }
    if (method === 'Bank transfer') {
      const bank = instructions.bankTransfer;
      return bank.bankName && bank.accountName && bank.accountNumber
        ? `Transfer to ${bank.bankName}. Account name: ${bank.accountName}. Account number: ${bank.accountNumber}. Use your order number as the payment reference. Staff will confirm your payment.`
        : 'Bank transfer details are not configured. Please contact the restaurant before placing a bank-transfer order.';
    }
    const mobile = instructions.mobileMoney[method];
    return mobile.number
      ? `Send the payment using ${method} to ${mobile.number}${mobile.accountName ? ` (${mobile.accountName})` : ''}. Use your order number as the reference and send proof to the restaurant for confirmation.`
      : `${method} payment details are not configured. Please contact the restaurant before placing this order.`;
  };

  const update = () => {
    const values = new FormData(form);
    const delivery = values.get('t') === 'Delivery';
    const zone = S.zones[Number(values.get('z'))];
    const fee = delivery && zone ? zone[1] : 0;
    const promoCode = String(values.get('c') || '').toUpperCase().trim();
    const discountRate = S.promos[promoCode] || 0;
    const discount = sub() * discountRate / 100;
    window._t = { fee, disc: discount, tot: sub() - discount + fee };

    $('#dl').style.display = delivery ? '' : 'none';
    $('#dl input').required = delivery;
    $('#tt').innerHTML = `<div><span>Subtotal</span><span>${fmt(sub())}</span></div>
      <div><span>Delivery fee</span><span>${fmt(fee)}</span></div>
      ${discount ? `<div><span>Discount (${discountRate}%)</span><span>−${fmt(discount)}</span></div>` : ''}
      <div class="g"><span>Total</span><span>${fmt(window._t.tot)}</span></div>
      ${delivery && sub() < S.cfg.min ? `<small style="color:var(--red)">Minimum delivery order is ${fmt(S.cfg.min)}.</small>` : ''}`;
    help.textContent = paymentHelp(values.get('m'));
  };

  form.addEventListener('input', update);
  form.addEventListener('change', update);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    update();
    const values = new FormData(form);
    const delivery = values.get('t') === 'Delivery';
    if (delivery && sub() < S.cfg.min) {
      toast('Add more items to reach the minimum');
      return;
    }
    if (values.get('m') === 'Bank transfer' &&
        !(instructions.bankTransfer.bankName && instructions.bankTransfer.accountName && instructions.bankTransfer.accountNumber)) {
      toast('Bank transfer details are not configured. Please contact the restaurant.');
      return;
    }
    if (values.get('m') !== 'Cash on delivery' && values.get('m') !== 'Bank transfer' &&
        !instructions.mobileMoney[values.get('m')].number) {
      toast('Mobile-money payment details are not configured. Please contact the restaurant.');
      return;
    }

    const button = form.querySelector('button[type="submit"], button:not([type])');
    button.disabled = true;
    const items = Object.entries(cart).map(([id, quantity]) => `${quantity}× ${S.items[id].name}`);
    try {
      const order = await api('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          name: values.get('n'),
          phone: values.get('p'),
          type: values.get('t'),
          address: values.get('a') || '',
          payment: values.get('m'),
          total: window._t.tot,
          items,
          note: window._note
        })
      });

      const message = `Hello Msosi Chap, order ${order.orderNumber}\nName: ${order.name}\n${order.items.join('\n')}\nTotal: ${fmt(order.total)}\n${order.type}${order.address ? ` – ${order.address}` : ''}\nPayment: ${order.payment}${order.note ? `\nNote: ${order.note}` : ''}`;
      const paymentMessage = values.get('m') === 'Cash on delivery'
        ? 'Pay the rider when your food arrives.'
        : paymentHelp(values.get('m'));

      cart = {};
      cnt();
      dlg('Order received', `<p><strong>Order #${order.orderNumber}</strong></p>
        <p>Total ${fmt(order.total)}. ${paymentMessage}</p>
        <p>Payment status: ${order.paymentStatus}. Staff will confirm manual payments.</p>
        <a class="btn wa" target="_blank" rel="noopener" href="${wa(message)}">Send order via WhatsApp</a>
        <button class="btn o" id="track-new-order" type="button">Track order</button>`);
      $('#track-new-order').onclick = () => {
        d.close();
        trackNo(order.orderNumber);
      };
    } catch (error) {
      toast(error.message || 'Could not save your order. Please try again.');
    } finally {
      if ($('#cof')) {
        $('#cof').querySelector('button').disabled = false;
      }
    }
  });
  update();
};
