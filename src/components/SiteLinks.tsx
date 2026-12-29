/** The sister sites, shown in the title row of the home page and of Supply Chain: stock codes and the company list come from them. */
const SITES = [['MalzemeKodu', 'https://malzemekodu.com', '/partners/malzemekodu.png'], ['TradeArtery', 'https://tradeartery.com', '/partners/tradeartery.svg']];

export const SiteLinks = () => (
  <>
    {SITES.map(([name, href, logo]) => (
      <a key={name} href={href} target="_blank" rel="noopener noreferrer" className="card flex items-center gap-2 whitespace-nowrap px-3.5 py-2 text-[13px] font-semibold">
        <img src={logo} alt="" width={22} height={22} />{name} <span aria-hidden="true">↗</span></a>))}
  </>
);
