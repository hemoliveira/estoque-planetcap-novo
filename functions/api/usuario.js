const express = require("express");
const router = express.Router();
const { db, resolveDateRange } = require("./helpers");

// Endpoint de login customizado que consulta a coleção 'usuario'
router.post("/login", async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.json({ success: false, errors: { reason: "Usuário e senha são obrigatórios." } });
  }

  try {
    const snapshot = await db.collection("usuario")
      .where("username", "==", username)
      .where("password", "==", password)
      .limit(1)
      .get();

    if (snapshot.empty) {
      return res.json({ success: false, errors: { reason: "Usuário ou Senha inválida. Tente novamente!" } });
    }

    const userData = snapshot.docs[0].data();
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
  }
});

// Endpoints de Usuários
router.get("/usuarios", async (req, res) => {
  try {
    const snapshot = await db.collection("usuario").orderBy("username").get();
    
    // Pegar nomes de lojas amigáveis
    const lojasSnapshot = await db.collection("loja").get();
    const lojaMap = {};
    lojasSnapshot.forEach(doc => { lojaMap[doc.id] = doc.data().nome; });

    const list = [];
    snapshot.forEach(doc => {
      const d = doc.data();
      list.push({
        ID: doc.id,
        USERNAME: d.username,
        PASSWORD: d.password || "",
        PERFIL: d.perfil,
        ESTOQUE: d.estoque === 1 ? "Sim" : "Não",
        CONTROLE_CI: d.controle_ci === 1 ? "Sim" : "Não",
        CADASTRO_CLIENTE: d.cadastro === 1 ? "Sim" : "Não",
        LOJAS: d.lojas || []
      });
    });
    res.json({ total: list.length, results: list });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

router.post("/usuarios/novo", async (req, res) => {
  const { USERNAME, PASSWORD, PERFIL, ESTOQUE, CONTROLE_CI, CADASTRO_CLIENTE, LOJAS } = req.body;
  if (!USERNAME || !PASSWORD) return res.json({ success: false, errors: { reason: "Usuário e Senha são obrigatórios" } });

  try {
    const exists = await db.collection("usuario").where("username", "==", USERNAME).limit(1).get();
    if (!exists.empty) {
      return res.json({ success: false, errors: { reason: "Usuário já cadastrado!" } });
    }

    const arrayLojas = LOJAS ? LOJAS.split(",").filter(x => x !== "") : [];

    const docRef = await db.collection("usuario").add({
      username: USERNAME,
      password: PASSWORD,
      perfil: PERFIL,
      estoque: ESTOQUE === "Sim" ? 1 : 0,
      controle_ci: CONTROLE_CI === "Sim" ? 1 : 0,
      cadastro: CADASTRO_CLIENTE === "Sim" ? 1 : 0,
      lojas: arrayLojas
    });

    res.json({ success: true, id: docRef.id });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

router.post("/usuarios/editar", async (req, res) => {
  const { id, USERNAME, PASSWORD, PERFIL, ESTOQUE, CONTROLE_CI, CADASTRO_CLIENTE, LOJAS } = req.body;
  if (!id || !USERNAME || !PASSWORD) return res.json({ success: false, errors: { reason: "ID, Usuário e Senha são obrigatórios" } });

  try {
    const exists = await db.collection("usuario").where("username", "==", USERNAME).get();
    let duplicado = false;
    exists.forEach(doc => {
      if (doc.id !== id) duplicado = true;
    });

    if (duplicado) {
      return res.json({ success: false, errors: { reason: "Nome de Usuário já está sendo utilizado!" } });
    }

    const arrayLojas = LOJAS ? LOJAS.split(",").filter(x => x !== "") : [];

    await db.collection("usuario").doc(id).update({
      username: USERNAME,
      password: PASSWORD,
      perfil: PERFIL,
      estoque: ESTOQUE === "Sim" ? 1 : 0,
      controle_ci: CONTROLE_CI === "Sim" ? 1 : 0,
      cadastro: CADASTRO_CLIENTE === "Sim" ? 1 : 0,
      lojas: arrayLojas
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
    const userSnapshot = await db.collection("usuario").where("username", "==", username).limit(1).get();
    if (userSnapshot.empty) {
      return res.json({ total: 0, results: [] });
    }
    const userData = userSnapshot.docs[0].data();
    const isSpecial = userData.perfil === "ADMINISTRADOR" || userData.perfil === "SUPERVISOR";
    
    const lojasSnapshot = await db.collection("loja").orderBy("nome").get();
    const list = [];
    lojasSnapshot.forEach(doc => {
      const d = doc.data();
      if (isSpecial || (userData.lojas && userData.lojas.includes(doc.id))) {
        list.push({
          ID: doc.id,
          NOME: d.nome
        });
      }
    });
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
      .where("password", "==", currentPassword)
      .limit(1)
      .get();
    
    if (snapshot.empty) {
      return res.json({ success: false, errors: { reason: "Senha atual incorreta." } });
    }
    
    const docId = snapshot.docs[0].id;
    await db.collection("usuario").doc(docId).update({ password: newPassword });
    res.json({ success: true });
  } catch (error) {
    res.json({ success: false, errors: { reason: error.toString() } });
  }
});

// Histórico de Acessos
router.get("/usuarios/acessos", async (req, res) => {
  try {
    const { DATA_INICIAL, DATA_FINAL, limit, startAfter } = req.query;
    const { dataIStr, dataFStr } = resolveDateRange(DATA_INICIAL, DATA_FINAL);
    let query = db.collection("usuario_acesso");

    query = query
      .where("data", ">=", dataIStr + "T00:00:00")
      .where("data", "<=", dataFStr + "T23:59:59");

    query = query.orderBy("data", "desc");

    // Paginação com Cursor (startAfter)
    if (startAfter) {
      const startAfterDoc = await db.collection("usuario_acesso").doc(startAfter).get();
      if (startAfterDoc.exists) {
        query = query.startAfter(startAfterDoc);
      }
    }

    const pageSize = parseInt(limit) || 50;
    const snapshot = await query.limit(pageSize + 1).get();

    const docs = snapshot.docs;
    const hasMore = docs.length > pageSize;
    if (hasMore) {
      docs.pop();
    }

    const list = [];
    docs.forEach(doc => {
      const d = doc.data();
      list.push({
        ID: doc.id,
        USERNAME: d.username || d.USERNAME || "",
        DATA: d.data || d.DATA || "",
        SISTEMA: d.sistema || d.SISTEMA || "",
        IP: d.ip || d.IP || ""
      });
    });

    const lastRowId = list.length > 0 ? list[list.length - 1].ID : null;

    res.json({ total: list.length, results: list, hasMore, lastRowId });
  } catch (error) {
    res.status(500).send(error.toString());
  }
});

module.exports = router;
