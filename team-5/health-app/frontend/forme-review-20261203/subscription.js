// Isolated pricing proposal. No checkout, entitlement, quota or account changes.
export function createSubscription({icon, escapeHtml:esc, openModal, closeModal, render, toast}) {
  let cycle='monthly';
  const prices={monthly:{amount:'CA$7.99',period:'month',billing:'CA$7.99 billed monthly'},yearly:{amount:'CA$59.99',period:'year',billing:'CA$59.99 billed yearly'}};
  const button=(label,action,cls='button',extra='')=>`<button class="${cls}" data-action="${action}" ${extra}>${label}</button>`;
  const features=items=>`<ul class="subscription-features">${items.map(text=>`<li>${icon('check',17)}<span>${esc(text)}</span></li>`).join('')}</ul>`;
  function html(){const price=prices[cycle];return `<section class="subscription-page" aria-label="Subscription plans">
    <header class="heading"><button class="round" data-action="back" aria-label="Back">${icon('back')}</button><div class="grow"><h1>Plans</h1><p class="muted tiny spaced">A little support, your way.</p></div></header>
    <div class="subscription-cycle" role="group" aria-label="Plus billing period">${[['monthly','Monthly'],['yearly','Yearly']].map(([id,label])=>button(label,'sub-cycle',cycle===id?'active':'',`data-cycle="${id}" aria-pressed="${cycle===id}"`)).join('')}</div>
    <div class="subscription-cards">
      <article class="card subscription-free"><div class="subscription-card-head"><h2>Free</h2><span class="subscription-current">Current plan</span></div>
      ${features(['Initial workout plan','Workout logs','3 AI plan changes / month'])}</article>
      <article class="card subscription-plus"><div class="subscription-card-head"><h2>Plus</h2><span class="subscription-plus-mark" aria-hidden="true">${icon('plus',20)}</span></div>
        <p class="subscription-price"><strong>${price.amount}</strong><span>/ ${price.period}</span></p>
        <p class="subscription-billing">${price.billing}</p>
        ${features(['Everything in Free','Plan updated every week','Up to 30 AI plan changes / month'])}
        ${button('Preview Plus '+icon('arrow',18),'sub-preview','button subscription-cta')}
      </article>
    </div>
    <p class="subscription-footnote">Plan preview · No purchase or account changes</p>
  </section>`;}
  function handle(action,el){
    if(action==='sub-cycle'){
      if(Object.hasOwn(prices,el.dataset.cycle)){cycle=el.dataset.cycle;render();}
      return true;
    }
    if(action==='sub-preview'){
      const price=prices[cycle];
      openModal('Plus, at your pace.',`<div class="subscription-confirm"><p class="subscription-price"><strong>${price.amount}</strong><span>/ ${price.period}</span></p><p class="subscription-billing">${price.billing}</p>${features(['Plan updated every week','Up to 30 AI plan changes each month'])}<p class="subscription-demo-note">This is a design preview. No payment is taken and the sample plan stays Free.</p></div>`,button('Back to plans','sub-close','button secondary'));
      return true;
    }
    if(action==='sub-close'){closeModal();return true;}
    return false;
  }
  return {html,handle};
}
