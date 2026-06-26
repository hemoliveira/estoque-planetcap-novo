const express = require("express");
const router = express.Router();
const bcrypt = require("bcrypt");
const { db, resolveDateRange, getMapeamentosRelatorios } = require("./helpers");

const SALT_ROUNDS = 10;

function isBcryptHash(str) {
  return typeof str === "string" && (str.startsWith("$2b$") || str.startsWith("$2a$"));
}

// Endpoint de login
// Lazy-load node-fetch inside the login handler to speed up cold start
const { db, resolveDateRange, getMapeamentosRelatorios } = require("./helpers");

// Proxy de login que encaminha a requisição ao serviço Cloud Run e devolve a resposta com cabeçalhos CORS
router.post("/login", async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.json({ success: false, errors: { reason: "Usuário e senha são obrigatórios." } });
  }
  try {
    const snapshot = await db.collection("usuario")
      .where("username", "==", username)
      .limit(1)
      .get();

    if (snapshot.empty) {
      return res.json({ success: false, errors: { reason: "Usuário ou Senha inválida. Tente novamente!" } });
    }

    const doc = snapshot.docs[0];
    const userData = doc.data();
    const storedPassword = userData.password || "";

    let senhaValida = false;
    if (isBcryptHash(storedPassword)) {
      senhaValida = await bcrypt.compare(password, storedPassword);
    } else {
      // Senha ainda em texto puro (pré-migração): compara diretamente e migra
      senhaValida = password === storedPassword;
      if (senhaValida) {
        const hash = await bcrypt.hash(storedPassword, SALT_ROUNDS);
        await db.collection("usuario").doc(doc.id).update({ password: hash });
      }
    }

    if (!senhaValida) {
      return res.json({ success: false, errors: { reason: "Usuário ou Senha inválida. Tente novamente!" } });
    }

    if (userData.estoque !== 1) {
      return res.json({ success: false, errors: { reason: "Usuário sem permissão de acesso!" } });
    }

    // Registrar histórico de acesso
    try {
      const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
      const agora = new Date();
      const dataStr = agora.getFullYear() + "-" +
                      String(agora.getMonth() + 1).padStart(2, '0') + "-" +
                      String(agora.getDate()).padStart(2, '0') + " " +
                      String(agora.getHours()).padStart(2, '0') + ":" +
                      String(agora.getMinutes()).padStart(2, '0') + ":" +
                      String(agora.getSeconds()).padStart(2, '0');

      await db.collection("usuario_acesso").add({
        username: userData.username,
        data: dataStr,
        ip: String(ip).replace('::ffff:', ''),
        sistema: "ESTOQUE"
      });
    } catch (e) {
      console.error("Erro ao gravar histórico de acesso:", e);
    }

    res.json({
      success: true,
      user: {
        username: userData.username,
        perfil: userData.perfil
      }
    });
  } catch (error) {
    res.json({ success: false, errors: { reason: "Erro ao processar login: " + error.toString() } });
    const fetch = require("node-fetch");
const response = await fetch("https://api-gchbaaojxa-uc.a.run.app/api/login", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ username, password })
});
    const data = await response.json();
    // Garante cabeçalho CORS
    res.set("Access-Control-Allow-Origin", "*");
    res.json(data);
  } catch (err) {
    console.error("Erro ao chamar Cloud Run:", err);
    res.json({ success: false, errors: { reason: "Erro ao conectar ao serviço de login." } });
  }
});

// Endpoints de Usuários
router.get("/usuarios", async (req, res) => {
  try {
    const snapshot = await db.collection("usuario").orderBy("username").get();
    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      list.push({
        ID: doc.id,
        USERNAME: d.username,
        PERFIL: d.perfil,
        LOJAS: d.lojas || []
      });
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/usuarios/novo", async (req, res) => {
  const { USERNAME, PASSWORD, PERFIL, LOJAS } = req.body;
  if (!USERNAME || !PASSWORD) return res.json({ success: false, errors: { reason: "Usuário e Senha são obrigatórios" } });
  try {
    const exists = await db.collection("usuario").where("username", "==", USERNAME).limit(1).get();
    if (!exists.empty) {
      return res.json({ success: false, errors: { reason: "Usuário já cadastrado!" } });
    }
    const arrayLojas = LOJAS ? LOJAS.split(",").filter(x => x !== "") : [];
    const hash = await bcrypt.hash(PASSWORD, SALT_ROUNDS);

    const docRef = await db.collection("usuario").add({
      username: USERNAME,
      password: hash,
      perfil: PERFIL,
      lojas: arrayLojas
    });
    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/usuarios/editar", async (req, res) => {
  const { id, USERNAME, PASSWORD, PERFIL, ESTOQUE, CONTROLE_CI, CADASTRO_CLIENTE, LOJAS } = req.body;
  if (!id || !USERNAME) return res.json({ success: false, errors: { reason: "ID e Usuário são obrigatórios" } });

  try {
    const exists = await db.collection("usuario").where("username", "==", USERNAME).limit(2).get();
    let duplicado = false;
    exists.forEach(doc => { if (doc.id !== id) duplicado = true; });
    if (duplicado) {
      return res.json({ success: false, errors: { reason: "Nome de Usuário já está sendo utilizado!" } });
    }
    const arrayLojas = LOJAS ? LOJAS.split(",").filter(x => x !== "") : [];

    const update = {
    await db.collection("usuario").doc(id).update({
      username: USERNAME,
      perfil: PERFIL,
      lojas: arrayLojas
    };

    // Só atualiza a senha se uma nova senha foi enviada
    if (PASSWORD && PASSWORD.trim() !== "") {
      update.password = isBcryptHash(PASSWORD) ? PASSWORD : await bcrypt.hash(PASSWORD, SALT_ROUNDS);
    }

    await db.collection("usuario").doc(id).update(update);
    });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/usuarios/deletar", async (req, res) => {
  const { id } = req.body;
  if (!id) return res.json({ success: false, errors: { reason: "ID é obrigatório" } });
  try {
    await db.collection("usuario").doc(id).delete();
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// Retorna as lojas permitidas para o usuário
router.get("/usuario/lojas", async (req, res) => {
  const username = req.query.username;
  if (!username) {
    return res.json({ total: 0, results: [] });
  }
  try {
    const [userSnapshot, { lojasList }] = await Promise.all([
      db.collection("usuario").where("username", "==", username).limit(1).get(),
      getMapeamentosRelatorios()
    ]);
    if (userSnapshot.empty) {
      return res.json({ total: 0, results: [] });
    }
    const userData = userSnapshot.docs[0].data();
    const isSpecial = userData.perfil === "ADMINISTRADOR" || userData.perfil === "SUPERVISOR";
    const lojasPermitidas = userData.lojas || [];
    const list = lojasList
      .filter(loja => isSpecial || lojasPermitidas.includes(loja.id))
      .map(loja => ({ ID: loja.id, NOME: loja.nome }));
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

// Alterar Senha
router.post("/usuarios/alterar-senha", async (req, res) => {
  const { username, currentPassword, newPassword } = req.body;
  if (!username || !currentPassword || !newPassword) {
    return res.json({ success: false, errors: { reason: "Todos os campos são obrigatórios." } });
  }
  try {
    const snapshot = await db.collection("usuario")
      .where("username", "==", username)
      .limit(1)
      .get();

    if (snapshot.empty) {
      return res.json({ success: false, errors: { reason: "Usuário não encontrado." } });
    }

    const doc = snapshot.docs[0];
    const storedPassword = doc.data().password || "";

    let senhaValida = false;
    if (isBcryptHash(storedPassword)) {
      senhaValida = await bcrypt.compare(currentPassword, storedPassword);
    } else {
      senhaValida = currentPassword === storedPassword;
    }

    if (!senhaValida) {
      return res.json({ success: false, errors: { reason: "Senha atual incorreta." } });
    }

    const hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await db.collection("usuario").doc(doc.id).update({ password: hash });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// Histórico de Acessos
router.get("/usuarios/acessos", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL } = req.query;
    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
    let query = db.collection("usuario_acesso");
    query = query
      .where("data", ">=", dataIStr + " 00:00:00")
      .where("data", "<=", dataFStr + " 23:59:59");
    const snapshot = await query.orderBy("data", "desc").limit(300).get();
    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      list.push({
        ID: doc.id,
        USERNAME: d.username || d.USERNAME || "",
        DATA: d.data || d.DATA || "",
        SISTEMA: d.sistema || d.SISTEMA || "",
        IP: d.ip || d.IP || ""
      });
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

module.exports = router;
