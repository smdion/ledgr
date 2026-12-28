"""
Work out the Simulation's shipped asset-class figures from public market history:
each class's compounded growth above US consumer prices and the standard deviation
of its 12-month return above them (src/lib/config/class-history.ts), and the 15
correlations of 12-month returns (src/lib/config/class-correlations.ts). The same
values are in reference-data/simulation-presets.json. DESIGN § The
Simulation's method and sources has the method; CALCULATIONS SIM-03 and SIM-06 hold the results.

The repo never holds the data: Kenneth French's terms forbid redistribution. Fetch
each file yourself into one folder, under these names:

  F-F_Research_Data_Factors_CSV.zip   French, US market and one-month T-bill
  Developed_ex_US_3_Factors_CSV.zip   French, Developed ex US (from July 1990)
  F-F_International_Indices.zip       French, International Indices (from 1975);
      all three from https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/
  feds200628.csv     Federal Reserve Board nominal yield curve (Gürkaynak, Sack, Wright),
                     https://www.federalreserve.gov/data/nominal-yield-curve.htm
  feds200805.csv     Federal Reserve Board TIPS yield curve,
                     https://www.federalreserve.gov/data/tips-yield-curve-and-inflation-compensation.htm
  bundesbank-1y.csv  Deutsche Bundesbank, BBSIS.M.I.ZST.ZI.EUR.S1311.B.A604.R01XX.R.A.A._Z._Z.A
  bundesbank-6y.csv  Deutsche Bundesbank, BBSIS.M.I.ZST.ZI.EUR.S1311.B.A604.R06XX.R.A.A._Z._Z.A
                     (monthly Svensson yields, 1 and 6 years, CSV export)
  jgbcme_all.csv     Ministry of Finance, Japan, JGB interest rates, historical data,
                     https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/index.htm
  cpi-*.json         US Bureau of Labor Statistics public API, series CUUR0000SA0
                     (CPI-U, not seasonally adjusted), one file per request of up to 10
                     years, together covering 1958 to the last month

Then, with numpy installed:

    python3 -I scripts/gen-class-history.py <folder>

The last two lines it prints (CLASSES, CORRELATIONS) are the rounded figures Ledgr
ships.
"""

import argparse
import csv
import glob
import json
import re
import zipfile

import numpy as np

NAMES = ["US Equities", "International Equities", "US Bonds", "International Bonds", "TIPS", "Cash"]
SHORT = ["USE", "IntE", "USB", "IntB", "TIPS", "Cash"]
N = 6  # bond maturity in years
PAIRS = [(i, j) for i in range(6) for j in range(i + 1, 6)]


def ym(y, m):
    return y * 12 + m - 1


def label(t):
    return f"{t // 12}-{t % 12 + 1:02d}"


def french(path):
    """Monthly total return (Mkt-RF + RF) and the T-bill (RF) of a French factors file."""
    z = zipfile.ZipFile(path)
    out = {}
    for line in z.read(z.namelist()[0]).decode("latin1").splitlines():
        c = [x.strip() for x in line.split(",")]
        if re.fullmatch(r"\d{6}", c[0]) and len(c) >= 5:
            out[ym(int(c[0][:4]), int(c[0][4:]))] = ((float(c[1]) + float(c[4])) / 100, float(c[4]) / 100)
    return out


def french_indices(path):
    """The all-countries index's market return (Mkt) in US dollars, monthly: the first table of
    Ind_all.Dat, "Value-Weight Dollar Returns, All 4 Data Items Not Reqd"."""
    text = zipfile.ZipFile(path).read("Ind_all.Dat").decode("latin1").splitlines()
    out, started = {}, False
    for line in text:
        c = line.split()
        if c and re.fullmatch(r"\d{6}", c[0]):
            started = True
            out[ym(int(c[0][:4]), int(c[0][4:]))] = float(c[1]) / 100
        elif started:
            break
    return out


def month_end(path, cols):
    """Last daily observation of each month, for a Fed curve file."""
    head, out = None, {}
    for r in csv.reader(open(path)):
        if head is None:
            if r and r[0] == "Date":
                head = {c: i for i, c in enumerate(r)}
            continue
        try:
            v = [float(r[head[c]]) for c in cols]
        except ValueError:
            continue
        if any(x != x for x in v):
            continue
        out[ym(int(r[0][:4]), int(r[0][5:7]))] = v
    return out


def zero_returns(y):
    """Monthly return of an N-year zero, from continuously compounded yields [N-1, N]."""
    out = {}
    for t in y:
        if t + 1 in y:
            a, b = y[t + 1]
            later = b + (a - b) / 12
            out[t + 1] = float(np.exp(N * y[t][1] / 100 - (N - 1 / 12) * later / 100) - 1)
    return out


def par_returns(y):
    """Monthly return of a par bond of N years (yearly coupon) from a par yield in percent."""
    out = {}
    for t in y:
        if t + 1 in y:
            c, r = y[t] / 100, y[t + 1] / 100
            times = np.arange(1, N + 1) - 1 / 12
            out[t + 1] = float((c / (1 + r) ** times).sum() + 1 / (1 + r) ** times[-1] - 1)
    return out


def buba(path):
    out = {}
    for r in csv.reader(open(path, encoding="utf-8-sig"), delimiter=";"):
        if re.fullmatch(r"\d{4}-\d\d", r[0]) and re.search(r"\d", r[1]):
            out[ym(int(r[0][:4]), int(r[0][5:]))] = float(r[1].replace(",", "."))
    return out


def jgb(path):
    """Last daily 1-year and 6-year yields of each month."""
    one, six = {}, {}
    for r in csv.reader(open(path)):
        if re.match(r"\d{4}/", r[0]):
            y, m, _ = map(int, r[0].split("/"))
            try:
                one[ym(y, m)], six[ym(y, m)] = float(r[1]), float(r[6])
            except ValueError:
                pass
    return one, six


def cpi(folder):
    out = {}
    for f in sorted(glob.glob(f"{folder}/cpi-*.json")):
        for d in json.load(open(f))["Results"]["series"][0]["data"]:
            try:
                out[ym(int(d["year"]), int(d["period"][1:]))] = float(d["value"])
            except ValueError:
                pass
    for t in range(min(out), max(out)):
        if t not in out:
            print("CPI gap filled:", label(t))
            out[t] = (out[t - 1] * out[t + 1]) ** 0.5
    return out


def rolled(s, k):
    return {t: float(np.prod([1 + s[t - i] for i in range(k)]) - 1) for t in s if all(t - i in s for i in range(k))}


def stambaugh(pan, start, end):
    """Means and covariance over the longest window: histories end together, start at different
    dates, and each shorter one is regressed on the longer ones (Stambaugh 1997)."""
    order = sorted(NAMES, key=lambda n: (max(min(pan[n]), start), NAMES.index(n)))
    cut = {n: sorted(t for t in pan[n] if start <= t <= end) for n in NAMES}
    mu, V, done = np.zeros(0), np.zeros((0, 0)), []
    for n in order:
        ts = cut[n]
        y = np.array([pan[n][t] for t in ts])
        if not done:
            mu, V = np.array([y.mean()]), np.array([[y.var()]])
        else:
            X = np.array([[pan[d][t] for d in done] for t in ts])
            A = np.column_stack([np.ones(len(ts)), X])
            b = np.linalg.lstsq(A, y, rcond=None)[0]
            res = (y - A @ b).var()
            B = b[1:]
            cov = V @ B
            V = np.block([[V, cov[:, None]], [cov[None, :], np.array([[res + B @ V @ B]])]])
            mu = np.append(mu, b[0] + B @ mu)
        done.append(n)
    ix = [done.index(n) for n in NAMES]
    return mu[ix], V[np.ix_(ix, ix)], {n: (label(cut[n][0]), label(cut[n][-1]), len(cut[n])) for n in NAMES}


def geo(s, a, b):
    ts = [t for t in s if a <= t <= b]
    return float(np.prod([1 + s[t] for t in ts]) ** (12 / len(ts)) - 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    D = ap.parse_args().folder

    us = french(f"{D}/F-F_Research_Data_Factors_CSV.zip")
    dev = {t: v[0] for t, v in french(f"{D}/Developed_ex_US_3_Factors_CSV.zip").items()}
    cash = {t: v[1] for t, v in us.items()}
    P = cpi(D)
    # International stocks: the International Indices until Developed ex US starts, then it.
    ind = french_indices(f"{D}/F-F_International_Indices.zip")
    intl = {**{t: r for t, r in ind.items() if t < min(dev)}, **dev}
    both = [t for t in ind if t in dev and t in P and t - 1 in P]
    real_geo = lambda s: float(np.prod([(1 + s[t]) / (P[t] / P[t - 1]) for t in both]) ** (12 / len(both)) - 1)
    x, y = np.array([ind[t] for t in both]), np.array([dev[t] for t in both])
    print(f"Overlap {label(both[0])} to {label(both[-1])}: International Indices {100*real_geo(ind):.2f}%, "
          f"Developed ex US {100*real_geo(dev):.2f}% a year above inflation; monthly correlation "
          f"{np.corrcoef(x, y)[0, 1]:.3f}, tracking {100*np.std(x - y, ddof=1)*12**.5:.1f}% a year")
    series = {
        "US Equities": {t: v[0] for t, v in us.items()},
        "International Equities": intl,
        "Cash": cash,
        "US Bonds": zero_returns(month_end(f"{D}/feds200628.csv", ["SVENY05", "SVENY06"])),
    }
    real_tips = zero_returns(month_end(f"{D}/feds200805.csv", ["TIPSY05", "TIPSY06"]))
    # A TIPS accrues prices two to three months late; two is used here.
    series["TIPS"] = {t: (1 + r) * P[t - 2] / P[t - 3] - 1 for t, r in real_tips.items() if t - 2 in P and t - 3 in P}
    de1, de6 = buba(f"{D}/bundesbank-1y.csv"), buba(f"{D}/bundesbank-6y.csv")
    jp1, jp6 = jgb(f"{D}/jgbcme_all.csv")

    def hedged(long, short):
        """Local return, less the local one-year yield, plus US cash: the bond with its currency hedged."""
        r = par_returns(long)
        return {t: x - ((1 + short[t - 1] / 100) ** (1 / 12) - 1) + cash[t] for t, x in r.items() if t - 1 in short and t in cash}

    de, jp = hedged(de6, de1), hedged(jp6, jp1)
    series["International Bonds"] = {t: 2 / 3 * de[t] + 1 / 3 * jp[t] if t in jp else de[t] for t in de}

    # Above inflation: each month's return over the month's change in consumer prices.
    real = {n: {t: (1 + r) / (P[t] / P[t - 1]) - 1 for t, r in s.items() if t in P and t - 1 in P} for n, s in series.items()}
    start = min(series["US Bonds"])
    end = min(max(s) for s in real.values())
    first = start + 11  # the first 12-month window ends here
    print("window", label(start), "to", label(end))

    # Growth and swing: 12-month returns above inflation, logs for the growth, simple for the swing.
    simple = {n: rolled(real[n], 12) for n in NAMES}
    logs = {n: {t: float(np.log1p(v)) for t, v in s.items()} for n, s in simple.items()}
    mu_log, _, info = stambaugh(logs, first, end)
    mu_s, V_s, _ = stambaugh(simple, first, end)
    sd = np.sqrt(np.diag(V_s))
    classes = {}
    print(f"\n{'class':24} {'from':8} {'to':8} {'n':>4}  own-geo  joined-geo  joined-sd")
    for i, n in enumerate(NAMES):
        g = float(np.exp(mu_log[i]) - 1)
        print(f"{n:24} {info[n][0]:8} {info[n][1]:8} {info[n][2]:>4}  {100*geo(real[n], start, end):6.2f}%  {100*g:9.2f}%  {100*sd[i]:8.1f}%")
        classes[n] = {"compounded": round(g, 3), "volatility": round(float(sd[i]), 3)}

    # Correlations: 12-month total returns (before inflation).
    _, V, _ = stambaugh({n: rolled(series[n], 12) for n in NAMES}, first, end)
    d = np.sqrt(np.diag(V))
    C = V / np.outer(d, d)
    corr = {f"{NAMES[i]}|{NAMES[j]}": round(float(C[i, j]), 2) for i, j in PAIRS}
    R = np.eye(6)
    for i, j in PAIRS:
        R[i, j] = R[j, i] = corr[f"{NAMES[i]}|{NAMES[j]}"]
    print("\n" + "  ".join(f"{SHORT[i]}/{SHORT[j]} {C[i, j]:+.3f}" for i, j in PAIRS))
    print(f"rounded matrix: smallest eigenvalue {np.linalg.eigvalsh(R).min():.3f}, "
          f"smallest Cholesky pivot {np.diag(np.linalg.cholesky(R)).min():.3f}")
    print("CLASSES", json.dumps(classes))
    print("CORRELATIONS", json.dumps(corr))


main()
