import { GLOSSARY, GLOSSARY_CATEGORIES } from './glossary-data.js';

const list = document.getElementById('glossary-list');
const empty = document.getElementById('glossary-empty');
const input = document.getElementById('glossary-q');
const cats = document.getElementById('glossary-cats');
let category = '全部';

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null) continue;
    if (key === 'class') node.className = value;
    else node.setAttribute(key, value);
  }
  for (const child of [].concat(children || [])) {
    if (child == null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function renderCats() {
  cats.replaceChildren();
  for (const name of ['全部', ...GLOSSARY_CATEGORIES]) {
    const button = el('button', { type: 'button', 'aria-pressed': name === category ? 'true' : 'false' }, name);
    if (name === category) button.classList.add('primary');
    button.addEventListener('click', () => {
      category = name;
      renderCats();
      render();
    });
    cats.append(button);
  }
}

function render() {
  const query = input.value.trim().toLowerCase();
  const items = GLOSSARY.filter((term) => {
    if (category !== '全部' && term.category !== category) return false;
    if (!query) return true;
    return `${term.zh} ${term.en} ${term.body} ${term.category}`.toLowerCase().includes(query);
  });
  list.replaceChildren();
  for (const term of items) {
    list.append(el('article', { class: 'term', id: term.id }, [
      el('p', { class: 'cat' }, term.category),
      el('h2', {}, [term.zh, el('span', { class: 'en' }, term.en)]),
      el('p', {}, term.body),
    ]));
  }
  empty.hidden = items.length > 0;
}

renderCats();
input.addEventListener('input', render);
render();
