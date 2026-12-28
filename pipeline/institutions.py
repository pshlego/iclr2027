"""Institution normalization.

Key idea: OpenReview profile history stores an institution *domain* next to the
free-text name. Reducing that domain to its registrable part
(cs.stanford.edu -> stanford.edu, mails.tsinghua.edu.cn -> tsinghua.edu.cn)
merges typos, departments and sub-labs automatically. A small alias table then
merges multi-domain organizations (DeepMind -> Google, FAIR -> Meta, CAS
institutes -> CAS) and gives well-known places their short display names.
"""
import re
from collections import Counter

# second-level public suffixes we need to keep one more label for
MULTI_SUFFIX = {
    "ac.kr", "co.kr", "re.kr", "or.kr", "go.kr", "edu.cn", "ac.cn", "com.cn", "org.cn", "net.cn",
    "ac.uk", "co.uk", "org.uk", "edu.au", "com.au", "org.au", "ac.jp", "co.jp", "or.jp",
    "edu.sg", "com.sg", "edu.hk", "com.hk", "org.hk", "ac.il", "co.il", "ac.in", "edu.in", "co.in",
    "res.in", "edu.tw", "com.tw", "ac.ae", "edu.sa", "ac.at", "ac.nz", "ac.za", "edu.br", "com.br",
    "edu.mx", "edu.tr", "edu.pl", "edu.it", "edu.vn", "ac.th", "ac.id", "edu.my", "edu.pk", "edu.eg",
    "edu.ar", "edu.co", "ac.ir", "edu.ph", "edu.mo", "ac.be", "ac.cy", "edu.gr", "edu.es",
}

PERSONAL = {
    "gmail.com", "googlemail.com", "qq.com", "163.com", "126.com", "foxmail.com", "outlook.com",
    "hotmail.com", "yahoo.com", "icloud.com", "me.com", "live.com", "proton.me", "protonmail.com",
    "naver.com", "hanmail.net", "daum.net", "sina.com", "yeah.net", "aliyun.com", "mail.com",
    "pm.me", "gmx.de", "web.de", "yandex.ru", "msn.com", "outlook.kr",
}

# domain (after registrable reduction) -> canonical domain
ALIAS = {
    # Google
    "deepmind.com": "google.com", "deepmind.google": "google.com", "research.google": "google.com",
    "google.org": "google.com", "x.team": "google.com", "waymo.com": "google.com",
    # Meta
    "fb.com": "meta.com", "facebook.com": "meta.com", "metademolab.com": "meta.com",
    # Microsoft
    "microsoft.de": "microsoft.com",
    # Amazon
    "amazon.science": "amazon.com", "a2z.com": "amazon.com", "amazon.de": "amazon.com",
    "amazon.co.uk": "amazon.com", "amazon.co.jp": "amazon.com",
    # Alibaba
    "alibaba.com": "alibaba-inc.com", "taobao.com": "alibaba-inc.com", "alibabacloud.com": "alibaba-inc.com",
    "tmall.com": "alibaba-inc.com", "alibabagroup.com": "alibaba-inc.com",
    "aliyun-inc.com": "alibaba-inc.com", "alipay.com": "antgroup.com",
    # ByteDance
    "tiktok.com": "bytedance.com", "bytedance.net": "bytedance.com",
    # Huawei
    "huawei.cn": "huawei.com", "navercloudcorp.com": "naver-corp", "navercorp.com": "naver-corp",
    "naver.com": "naver-corp", "mi.com": "xiaomi.com", "sony.net": "sony.com", "sonycsl.co.jp": "sony.com",
    "lgresearch.ai": "lg.com", "lg.co.kr": "lg.com", "noahlab.com.hk": "huawei.com",
    # IBM / Samsung / NAVER / LG
    "us.ibm.com": "ibm.com", "il.ibm.com": "ibm.com",
    "samsung.net": "samsung.com", "sait.samsung.co.kr": "samsung.com",
    "navercorp.com": "naver-corp", "navercloud.com": "naver-corp", "naverlabs.com": "naver-corp",
    "lgresearch.ai": "lgresearch.ai", "lgcorp.com": "lgresearch.ai",
    "kakaobrain.com": "kakaocorp.com", "kakao.com": "kakaocorp.com",
    # NVIDIA / Apple / Intel / Qualcomm
    "nvidia.cn": "nvidia.com", "apple.cn": "apple.com", "intel.cn": "intel.com",
    "qti.qualcomm.com": "qualcomm.com",
    # Chinese Academy of Sciences (all institutes merged; UCAS kept separate)
    "ia.ac.cn": "cas.cn", "ict.ac.cn": "cas.cn", "iscas.ac.cn": "cas.cn", "amss.ac.cn": "cas.cn",
    "siat.ac.cn": "cas.cn", "casia.cn": "cas.cn", "iie.ac.cn": "cas.cn", "ion.ac.cn": "cas.cn",
    "sibs.ac.cn": "cas.cn", "ihep.ac.cn": "cas.cn", "itp.ac.cn": "cas.cn", "cashq.ac.cn": "cas.cn",
    "ucas.edu.cn": "ucas.ac.cn", "mails.ucas.ac.cn": "ucas.ac.cn",
    # Universities with several domains
    "kaist.edu": "kaist.ac.kr", "uw.edu": "washington.edu", "toronto.edu": "utoronto.ca",
    "u.nus.edu": "nus.edu.sg", "comp.nus.edu.sg": "nus.edu.sg", "connect.ust.hk": "ust.hk",
    "hkust.edu.hk": "ust.hk", "connect.hkust-gz.edu.cn": "hkust-gz.edu.cn",
    "connect.hku.hk": "hku.hk", "connect.polyu.hk": "polyu.edu.hk", "polyu.hk": "polyu.edu.hk",
    "my.cityu.edu.hk": "cityu.edu.hk", "link.cuhk.edu.hk": "cuhk.edu.hk", "cuhk.edu.cn": "cuhk.edu.cn",
    "mila.quebec": "mila.quebec", "umontreal.ca": "umontreal.ca",
    "e.ntu.edu.sg": "ntu.edu.sg", "oxford.ac.uk": "ox.ac.uk", "cantab.net": "cam.ac.uk",
    "mpi-inf.mpg.de": "mpg.de", "tuebingen.mpg.de": "mpg.de", "is.mpg.de": "mpg.de",
    "ethz.ch": "ethz.ch", "inf.ethz.ch": "ethz.ch", "epfl.ch": "epfl.ch",
    "gatech.edu": "gatech.edu", "cc.gatech.edu": "gatech.edu",
    "illinois.edu": "illinois.edu", "uiuc.edu": "illinois.edu",
    "utexas.edu": "utexas.edu", "cs.utexas.edu": "utexas.edu",
    "shlab.org.cn": "pjlab.org.cn", "pjlab.org": "pjlab.org.cn",
    "baai.ac.cn": "baai.ac.cn", "allenai.org": "allenai.org",
    "kuaishou.cn": "kuaishou.com", "antgroup.com": "antgroup.com", "antfin.com": "antgroup.com",
    "sensetime.com": "sensetime.com", "zhipuai.cn": "zhipuai.cn", "z.ai": "zhipuai.cn",
    "moonshot.cn": "moonshot.cn", "msh.team": "moonshot.cn", "deepseek.com": "deepseek.com",
    "xiaohongshu.com": "xiaohongshu.com", "meituan.com": "meituan.com", "jd.com": "jd.com",
    "baidu.com": "baidu.com", "tencent.com": "tencent.com", "salesforce.com": "salesforce.com",
}

# canonical domain -> display name (others fall back to the most common name seen)
NAMES = {
    "google.com": "Google", "meta.com": "Meta", "microsoft.com": "Microsoft", "nvidia.com": "NVIDIA",
    "amazon.com": "Amazon", "apple.com": "Apple", "ibm.com": "IBM", "intel.com": "Intel",
    "qualcomm.com": "Qualcomm", "adobe.com": "Adobe", "salesforce.com": "Salesforce",
    "openai.com": "OpenAI", "anthropic.com": "Anthropic", "alibaba-inc.com": "Alibaba",
    "bytedance.com": "ByteDance", "tencent.com": "Tencent", "huawei.com": "Huawei",
    "baidu.com": "Baidu", "cnrs.fr": "CNRS", "umn.edu": "University of Minnesota", "purdue.edu": "Purdue University",
    "umass.edu": "UMass Amherst", "usc.edu": "USC", "unc.edu": "UNC Chapel Hill", "ucsb.edu": "UC Santa Barbara",
    "ucdavis.edu": "UC Davis", "uci.edu": "UC Irvine", "rutgers.edu": "Rutgers University", "a-star.edu.sg": "A*STAR", "xiaomi.com": "Xiaomi", "sony.com": "Sony",
    "lg.com": "LG", "naver-corp": "NAVER", "stepfun.com": "StepFun", "moonshot.ai": "Moonshot AI",
    "meituan.com": "Meituan", "samsung.com": "Samsung", "jd.com": "JD.com", "sensetime.com": "SenseTime", "antgroup.com": "Ant Group", "kuaishou.com": "Kuaishou",
    "meituan.com": "Meituan", "jd.com": "JD.com", "xiaohongshu.com": "Xiaohongshu",
    "sensetime.com": "SenseTime", "zhipuai.cn": "Zhipu AI", "moonshot.cn": "Moonshot AI",
    "deepseek.com": "DeepSeek", "samsung.com": "Samsung", "naver-corp": "NAVER",
    "lgresearch.ai": "LG AI Research", "kakaocorp.com": "Kakao", "sony.com": "Sony",
    "cas.cn": "Chinese Academy of Sciences", "ucas.ac.cn": "UCAS", "pjlab.org.cn": "Shanghai AI Laboratory",
    "baai.ac.cn": "BAAI", "mpg.de": "Max Planck Society", "mila.quebec": "Mila",
    "allenai.org": "Allen Institute for AI", "vectorinstitute.ai": "Vector Institute",
    "tsinghua.edu.cn": "Tsinghua University", "pku.edu.cn": "Peking University",
    "sjtu.edu.cn": "Shanghai Jiao Tong University", "zju.edu.cn": "Zhejiang University",
    "fudan.edu.cn": "Fudan University", "ustc.edu.cn": "USTC", "nju.edu.cn": "Nanjing University",
    "ruc.edu.cn": "Renmin University of China", "sysu.edu.cn": "Sun Yat-sen University",
    "hit.edu.cn": "Harbin Institute of Technology", "buaa.edu.cn": "Beihang University",
    "westlake.edu.cn": "Westlake University", "ust.hk": "HKUST", "hkust-gz.edu.cn": "HKUST (Guangzhou)",
    "hku.hk": "University of Hong Kong", "cuhk.edu.hk": "CUHK", "cuhk.edu.cn": "CUHK-Shenzhen",
    "polyu.edu.hk": "Hong Kong PolyU", "cityu.edu.hk": "City University of Hong Kong",
    "kaist.ac.kr": "KAIST", "snu.ac.kr": "Seoul National University", "postech.ac.kr": "POSTECH",
    "yonsei.ac.kr": "Yonsei University", "korea.ac.kr": "Korea University", "skku.edu": "Sungkyunkwan University",
    "unist.ac.kr": "UNIST", "hanyang.ac.kr": "Hanyang University", "gist.ac.kr": "GIST",
    "nus.edu.sg": "National University of Singapore", "ntu.edu.sg": "Nanyang Technological University",
    "mit.edu": "MIT", "stanford.edu": "Stanford University", "berkeley.edu": "UC Berkeley",
    "cmu.edu": "Carnegie Mellon University", "princeton.edu": "Princeton University",
    "harvard.edu": "Harvard University", "washington.edu": "University of Washington",
    "ucla.edu": "UCLA", "ucsd.edu": "UC San Diego", "nyu.edu": "New York University",
    "columbia.edu": "Columbia University", "cornell.edu": "Cornell University", "upenn.edu": "University of Pennsylvania",
    "illinois.edu": "UIUC", "utexas.edu": "UT Austin", "umich.edu": "University of Michigan",
    "gatech.edu": "Georgia Tech", "umd.edu": "University of Maryland", "wisc.edu": "UW-Madison",
    "usc.edu": "University of Southern California", "jhu.edu": "Johns Hopkins University",
    "utoronto.ca": "University of Toronto", "umontreal.ca": "Université de Montréal", "mcgill.ca": "McGill University",
    "ox.ac.uk": "University of Oxford", "cam.ac.uk": "University of Cambridge", "ucl.ac.uk": "UCL",
    "imperial.ac.uk": "Imperial College London", "ed.ac.uk": "University of Edinburgh",
    "ethz.ch": "ETH Zurich", "epfl.ch": "EPFL", "tum.de": "TU Munich", "uni-tuebingen.de": "University of Tübingen",
    "inria.fr": "Inria", "kaust.edu.sa": "KAUST", "mbzuai.ac.ae": "MBZUAI", "u-tokyo.ac.jp": "University of Tokyo",
    "riken.jp": "RIKEN", "technion.ac.il": "Technion", "weizmann.ac.il": "Weizmann Institute",
    "tau.ac.il": "Tel Aviv University", "uva.nl": "University of Amsterdam", "iisc.ac.in": "IISc Bangalore",
}

INDUSTRY_EXTRA = {"naver-corp", "zhipuai.cn", "moonshot.cn", "huawei.com"}
# headquarters country for multinationals (affiliation strings often name a local office)
HQ = {"microsoft.com": "US", "google.com": "US", "meta.com": "US", "amazon.com": "US", "apple.com": "US",
      "nvidia.com": "US", "ibm.com": "US", "intel.com": "US", "adobe.com": "US", "salesforce.com": "US",
      "openai.com": "US", "anthropic.com": "US", "alibaba-inc.com": "CN", "huawei.com": "CN",
      "tencent.com": "CN", "bytedance.com": "CN", "baidu.com": "CN", "samsung.com": "KR",
      "naver-corp": "KR", "lg.com": "KR", "sony.com": "JP", "antgroup.com": "CN"}
ACADEMIA_EXTRA = {"vectorinstitute.ai", "mila.quebec", "allenai.org", "riken.jp", "pjlab.org.cn",
                  "baai.ac.cn", "cas.cn", "mpg.de", "inria.fr", "kaist.ac.kr", "skku.edu"}
COMMERCIAL_TLD = (".com", ".ai", ".io", ".co", ".tech", ".inc", ".team", ".dev")

TLD_COUNTRY = {
    "kr": "KR", "cn": "CN", "jp": "JP", "uk": "GB", "de": "DE", "fr": "FR", "ch": "CH", "ca": "CA",
    "sg": "SG", "hk": "HK", "au": "AU", "in": "IN", "il": "IL", "nl": "NL", "it": "IT", "es": "ES",
    "se": "SE", "dk": "DK", "fi": "FI", "at": "AT", "be": "BE", "tw": "TW", "ae": "AE", "sa": "SA",
    "edu": "US", "quebec": "CA", "br": "BR", "pl": "PL", "no": "NO", "ie": "IE", "pt": "PT",
    "cz": "CZ", "nz": "NZ", "mo": "MO", "vn": "VN", "tr": "TR", "gr": "GR", "ru": "RU",
}


def registrable(domain):
    d = (domain or "").strip().lower()
    d = d.split("@")[-1]
    d = re.sub(r"^https?://", "", d).split("/")[0].removeprefix("www.")
    if not d or "." not in d:
        return ""
    if d in ALIAS:
        return ALIAS[d]
    parts = d.split(".")
    n = 3 if ".".join(parts[-2:]) in MULTI_SUFFIX else 2
    base = ".".join(parts[-n:])
    if base.endswith(".mpg.de") or base == "mpg.de":
        base = "mpg.de"
    return ALIAS.get(base, base)


def norm_name(name):
    s = (name or "").lower()
    s = re.sub(r"\(.*?\)", " ", s)
    s = re.sub(r"[^a-z0-9 ]+", " ", s)
    s = re.sub(r"\b(the|of|and|at|inc|ltd|llc|co)\b", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def is_industry(key):
    if key in INDUSTRY_EXTRA:
        return True
    if key in ACADEMIA_EXTRA or key.startswith("name:"):
        return False
    return key.endswith(COMMERCIAL_TLD) or ".co." in key or key.endswith((".com.cn", ".co.kr"))


class Registry:
    """Collects (name, domain, country) observations, then resolves keys."""

    def __init__(self):
        self.names = {}        # key -> Counter(name)
        self.countries = {}    # key -> Counter(country)
        self.name_to_key = {}  # norm_name -> Counter(key)

    def observe(self, inst):
        name, dom = inst.get("name", ""), inst.get("domain", "")
        key = registrable(dom)
        if key in PERSONAL:
            key = ""
        if not key:
            return
        self.names.setdefault(key, Counter())[name.strip()] += 1
        if inst.get("country"):
            self.countries.setdefault(key, Counter())[inst["country"]] += 1
        if name:
            self.name_to_key.setdefault(norm_name(name), Counter())[key] += 1

    def key_for(self, inst):
        key = registrable(inst.get("domain", ""))
        if key and key not in PERSONAL:
            return key
        nn = norm_name(inst.get("name", ""))
        if nn in self.name_to_key:
            return self.name_to_key[nn].most_common(1)[0][0]
        return f"name:{nn}" if nn else ""

    def key_for_email(self, email):
        key = registrable(email)
        return "" if (not key or key in PERSONAL) else key

    def display(self, key, fallback_names=None):
        if key in NAMES:
            return NAMES[key]
        c = self.names.get(key) or fallback_names
        if c:
            return c.most_common(1)[0][0]
        return key.removeprefix("name:").title()

    def country(self, key):
        if key in HQ:
            return HQ[key]
        c = self.countries.get(key)
        if c:
            return c.most_common(1)[0][0]
        tld = key.rsplit(".", 1)[-1]
        return TLD_COUNTRY.get(tld, "")
